/* How often to draw. A phone that draws as fast as it can gets hot and then slow; a steady 30 is enough for most games, and a menu or a
 * pause needs less. The rate comes from the game each frame, so a computer can simply say null (every frame of its screen).
 * Also: which frames to skip while a panel covers the scene, and how `quality` can still judge the device although the rate is held down. */

export const PACE_DEFAULTS = {
  slackMs: 4,        // a frame this much too early or late is still the one we waited for; keep it under half a frame of a 120 Hz screen
  under: 3,          // below a panel that hides part of the scene, draw one frame in this many
  longestMs: 1000,   // a longer hole between frames is a hidden tab: it says nothing about the device
  lowFps: 40, highFps: 55,   // the same two numbers as in `quality`
};

/** The first state that is true decides: pickRate([[paused, 10], [loading, null], [atHome, 10]], 30). null = every frame of the screen. */
export function pickRate(states, usual = null) { for (const [on, rate] of states) if (on) return rate; return usual; }

/**
 * Milliseconds this frame would have taken without the limit. Held at 30, a fast phone looks exactly like a slow one; what tells them apart is the work.
 * On time it is never slow: either fast, with real room to spare, or in between, so the picture stays as it is.
 * @param gap   milliseconds since the frame before
 * @param rate  frames a second that were asked for
 * @param load  {code, card}: milliseconds of work in a frame, card null = unknown, as for `quality`
 */
export function freeTime(gap, rate, load, opts = {}) {
  const o = { ...PACE_DEFAULTS, ...opts };
  if (gap > 1000 / rate + o.slackMs) return gap;
  const work = Math.max(load?.code || 0, load?.card || 0);
  return work > 0 && work <= 1000 / o.highFps ? Math.max(1, work) : 2000 / (o.lowFps + o.highFps);   // nothing measured yet: neither fast nor slow
}

/**
 * @param {object} opts  PACE_DEFAULTS
 * @returns pace
 *   take(ms, rate, how) ask once in every frame of the browser, with its timestamp -> true: run this one. rate null or 0 = all of them.
 *                      Skip the whole frame when it says false; the next one gets all of the time.
 *                      how = {minGapMs}: instead of a beat, run the first frame at least this long after the last one that ran. For 60 on a
 *                      screen that has only a few frames to choose from: minGapMs 15.3 = every frame at 60 Hz, every second at 90 and 120, every third at 144
 *   gap                milliseconds between the last two that ran, 0 at first
 *   cover(who, how)    something lies over the scene: 'part' (a panel), 'all' (nothing can be seen), null (gone again). who = any object or word
 *   wantsPicture()     once per frame that runs: false = the game goes on, but leave the last picture where it is
 *   ticks(load)        how many times to call quality.tick(ms) now: the frames there would have been without the limit
 */
export function createPace(opts = {}) {
  const o = { ...PACE_DEFAULTS, ...opts }, covers = new Map();
  let due = null, last = null, gap = 0, held = null, count = 0, owed = 0;
  function run(ms, rate) { gap = last === null ? 0 : Math.max(0, ms - last); last = ms; held = rate; return true; }
  return {
    get gap() { return gap; },
    take(ms, rate = null, how = null) {
      if (!(rate > 0)) { due = ms; return run(ms, null); }
      if (how?.minGapMs > 0) {
        const since = last === null ? -1 : ms - last;   // below 0: first frame, or the clock went back
        if (since >= 0 && since < how.minGapMs) return false;
        due = ms; return run(ms, rate);
      }
      const every = 1000 / rate;
      if (due === null) { due = ms + every; return run(ms, rate); }
      // due very far ahead: the rate has just gone up, or the clock went back
      if (ms < due - o.slackMs && due - ms <= every + o.slackMs) return false;
      // on time: stay on the beat, so the average is right on any screen. Late: start anew instead of hurrying after it
      due = Math.abs(ms - due) <= o.slackMs ? due + every : ms + every;
      return run(ms, rate);
    },
    cover(who, how) { if (how) covers.set(who, how); else covers.delete(who); },
    wantsPicture() {
      if (!covers.size) { count = 0; return true; }
      for (const how of covers.values()) if (how === 'all') return false;
      return count++ % o.under === 0;
    },
    ticks(load) {
      if (held === null || !gap || gap > o.longestMs) { owed = 0; return 1; }
      owed += gap / freeTime(gap, held, load, o);
      const n = Math.floor(owed); owed -= n; return n;
    },
  };
}
