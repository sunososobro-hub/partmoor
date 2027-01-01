/* partmoor 0.42.0 budget | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Work that may take a few frames, a few milliseconds in each: new pieces of a map, pictures that arrive while the player walks. Done all at
 * once it is a hitch. Every frame does at least one step, so nothing waits forever on a slow phone. No three.js needed. */

const BUDGET_DEFAULTS = {
  ms: 4,             // milliseconds of this work in one frame
};

/**
 * @param {object} opts  BUDGET_DEFAULTS, plus onError(e) when a job throws (the others go on)
 * @returns budget
 *   add(work, {order, key})   work() is one step. When it gives back an iterator (a generator function does), each next() is a step.
 *                    Lowest order first, then first come first served; a job that has begun is finished before the next one of the same order.
 *                    key: a new job with the same key takes the place of the old one
 *   run(ms)          once in every frame. ms overrules the budget, for example Infinity behind a loading screen -> steps done
 *   drop(key)        forget it, begun or not -> true when it was there
 *   size             jobs left
 */
function createBudget(opts = {}) {
  const o = { ...BUDGET_DEFAULTS, onError: e => console.error('partmoor budget:', e), ...opts }, now = o.now || (() => performance.now());
  let jobs = [], nth = 0;
  const remove = job => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1); job.gone = true; };
  const close = job => { if (job.busy) return;   // a generator cannot be closed while it runs: step() does it afterwards
    try { job.steps?.return?.(); } catch (e) { o.onError(e); } };   // its `finally` can clean up
  function step(job) {
    try {
      if (!job.steps) { const r = job.work(); if (typeof r?.next !== 'function') return remove(job); job.steps = r; if (job.gone) close(job); return; }
      job.busy = true; const { done } = job.steps.next(); job.busy = false;
      if (done) remove(job); else if (job.gone) close(job);
    } catch (e) { job.busy = false; remove(job); o.onError(e); }
  }
  const api = {
    get size() { return jobs.length; },
    add(work, { order = 0, key } = {}) {
      if (key !== undefined) api.drop(key);
      const job = { work, order, key, n: nth++, steps: null, gone: false };
      let i = jobs.length; while (i > 0 && jobs[i - 1].order > order) i--;   // kept in order, new ones after their equals
      jobs.splice(i, 0, job);
    },
    drop(key) { const job = jobs.find(j => j.key === key); if (!job) return false; remove(job); close(job); return true; },
    run(ms = o.ms) {
      const until = now() + ms; let done = 0;
      while (jobs.length) { step(jobs[0]); done++; if (now() >= until) break; }
      return done;
    },
  };
  return api;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { BUDGET_DEFAULTS, createBudget });
P.parts.budget = '0.42.0';
})();
