/* Draws more pixels while there is time to spare, and takes them back first when there is none. It never touches the picture: you read
 * `pixels` and size the canvas. It knows nothing of quality levels: your level says what there is without it (`base`), and everything else
 * of the level stays as it is. Call tick(ms, frame) once per drawn frame. Why not `quality`: that one counts whether frames come in time,
 * and on a phone held to thirty or sixty they do long before anyone can say how much room is left. */

export const RESOLUTION_DEFAULTS = {
  base: 1,              // pixels along each side without this part
  max: 1,               // never more than this
  blindMax: null,       // the limit while the graphics card's time is unknown; null = max
  step: 0.1,
  windowMs: 1000,       // one judgement
  settleMs: 3000,       // after a change nothing is judged: what was measured still holds old frames
  gapMs: 1000,          // a longer hole between frames is a hidden tab
  upAfter: 5,           // good windows in a row before one step up
  downAfter: 2,         // bad windows in a row before one step back
  room: 0.75,           // a step up only if the card's time would then still be within this share of the beat
  full: 0.9,            // the card taking more than this share of the beat is bad
  busy: 0.8,            // the page itself taking more than this share: no step up
  lateBy: 1.25,         // a frame is late when it comes this many beats after the one before
  lateShare: 0.1,       // more than this share of a window late is bad
  upFailMs: 60000,      // back down this soon after going up: going up was a mistake, and the next wait doubles
  upAfterMax: 320,
  tries: 3,             // after so many mistakes it stays below where the last one was
};

/**
 * @param {object} opts  RESOLUTION_DEFAULTS
 * @returns
 *   pixels            what to draw now, never under `base`
 *   setBase(base)     the level changed. A lighter one takes back what was added; a richer one keeps it
 *   reset()           only `base` again, and start judging anew
 *   tick(ms, frame)   frame = {gap, beat, code, card, skip}: milliseconds since the frame before and there should be, what a frame takes
 *                     the page and the graphics card (card null = unknown), and skip while nothing can be told (still building).
 *                     Returns 1 when more pixels are drawn from now, -1 when fewer, 0 as before
 */
export function createResolution(opts = {}) {
  const o = { ...RESOLUTION_DEFAULTS, ...opts };
  let base = o.base, pixels = base, ceiling = Infinity, mistakes = 0, upWait = o.upAfter, raisedAt = -Infinity;
  let t0 = null, quietUntil = null, frames = 0, late = 0, good = 0, bad = 0;

  // only the window under way is given up: short stops, such as a piece of the map being built, would otherwise never let it finish one
  const drop = () => { t0 = null; frames = late = 0; };
  const again = () => { drop(); quietUntil = null; good = bad = 0; };
  const round = v => Math.round(v * 1000) / 1000;

  function change(v, ms) { pixels = v; again(); quietUntil = ms + o.settleMs; }

  return {
    get pixels() { return pixels; },
    setBase(v) { if (v === base) return; pixels = v < base ? v : Math.max(pixels, v); base = v; again(); },
    reset() { pixels = base; again(); },
    tick(ms, { gap, beat, code = 0, card = null, skip = false } = {}) {
      if (skip || !(gap > 0) || gap > o.gapMs || !(beat > 0)) { drop(); return 0; }
      quietUntil ??= ms + o.settleMs;
      if (ms < quietUntil) return 0;
      if (t0 === null) { t0 = ms; return 0; }
      frames++;
      if (gap > beat * o.lateBy) late++;
      if (ms - t0 < o.windowMs) return 0;

      const isBad = late > frames * o.lateShare || (card !== null && card > beat * o.full);
      const limit = Math.min(ceiling, card === null ? o.blindMax ?? o.max : o.max);
      const next = round(Math.min(limit, pixels + o.step));
      // the card's time grows at most with the number of pixels, which is the side squared
      const fits = next > pixels && code <= beat * o.busy && (card === null || card * (next / pixels) ** 2 <= beat * o.room);
      t0 = ms; frames = late = 0;
      good = !isBad && fits ? good + 1 : 0;
      bad = isBad ? bad + 1 : 0;

      if (bad >= o.downAfter && pixels > base) {
        const v = round(Math.max(base, pixels - o.step));
        if (ms - raisedAt < o.upFailMs) {
          upWait = Math.min(o.upAfterMax, upWait * 2);
          if (++mistakes >= o.tries) ceiling = v;
        }
        change(v, ms);
        return -1;
      }
      if (good >= upWait) { raisedAt = ms; change(next, ms); return 1; }
      return 0;
    },
  };
}
