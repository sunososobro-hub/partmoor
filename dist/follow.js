/* partmoor 0.39.0 follow | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Where the others are, with few messages. Both sides go on in a straight line by themselves (dead reckoning); a message is sent only when that has become
 * wrong, and hardly ever by somebody far away. The follower glides to what it is told, so nobody sees the gaps. Only numbers: metres, radians, milliseconds. */

const FOLLOW_DEFAULTS = {
  minMs: 500,      // at most one message in this time ...
  stopMs: 150,     // ... except for starting and stopping, which show at once
  maxMs: 1500,     // somebody on the move is heard of at least this often
  farMs: 5000,     // the same for somebody far away
  off: .6,         // metres the guess may be wrong
  turn: .6,        // radians the look may be wrong
  still: .3,       // metres a second: slower than this is standing
  aheadMs: 2000,   // how long a guess goes on without news
  glide: 9,        // how fast the picture comes to the guess, bigger is quicker
  snap: 12,        // metres: further off than this it jumps
};
const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), cm = v => Math.round(v * 100) / 100;

/** For one's own place. step() every frame -> what to send ({x, z, turn, vx, vz}), or null */
function createSender(opts = {}) {
  const o = { ...FOLLOW_DEFAULTS, ...opts }; let was = null, sent = null, vx = 0, vz = 0;
  return {
    /** @param at {x, z, turn}  @param far nobody is close enough to see it */
    step(now, at, far = false) {
      if (was && now > was.now) { const s = (now - was.now) / 1000, k = Math.min(1, s * 12), jump = Math.hypot(at.x - was.x, at.z - was.z) > o.snap; vx += ((jump ? 0 : (at.x - was.x) / s) - vx) * k; vz += ((jump ? 0 : (at.z - was.z) / s) - vz) * k; }
      was = { x: at.x, z: at.z, now };
      const moving = Math.hypot(vx, vz) > o.still, news = () => { sent = { x: cm(at.x), z: cm(at.z), turn: cm(at.turn || 0), vx: moving ? cm(vx) : 0, vz: moving ? cm(vz) : 0, now, moving }; const { x, z, turn } = sent; return { x, z, turn, vx: sent.vx, vz: sent.vz }; };
      if (!sent) return news();
      const past = now - sent.now, s = Math.min(past, o.aheadMs) / 1000, off = Math.hypot(sent.x + sent.vx * s - at.x, sent.z + sent.vz * s - at.z), wrong = off > o.off || near(at.turn || 0, sent.turn) > o.turn;
      if (far) return past >= o.farMs && (off > o.off || moving !== sent.moving) ? news() : null;
      return moving !== sent.moving && past >= o.stopMs || wrong && past >= o.minMs || moving && past >= o.maxMs ? news() : null;
    },
    /** the next step sends again, whatever has changed: somebody new is listening */
    again() { sent = null; },
  };
}

/** For somebody else's place. push() with every message, step() every frame -> {x, z, turn, speed}, or null before the first message */
function createFollower(opts = {}) {
  const o = { ...FOLLOW_DEFAULTS, ...opts }; let told = null, at = null;
  return {
    push(now, m) { if ([m?.x, m?.z, m?.turn, m?.vx, m?.vz].every(Number.isFinite)) told = { ...m, now }; },
    step(now, seconds) {
      if (!told) return null;
      const past = now - told.now, s = Math.min(Math.max(0, past), o.aheadMs) / 1000, x = told.x + told.vx * s, z = told.z + told.vz * s, k = 1 - Math.exp(-o.glide * Math.max(0, seconds));
      if (!at || Math.hypot(x - at.x, z - at.z) > o.snap) at = { x, z, turn: told.turn };
      else { const go = past < o.aheadMs ? Math.max(0, seconds) : 0; at.x += told.vx * go; at.z += told.vz * go; at.x += (x - at.x) * k; at.z += (z - at.z) * k;   // carried along first: gliding alone would always trail behind
        at.turn += Math.atan2(Math.sin(told.turn - at.turn), Math.cos(told.turn - at.turn)) * k; }
      return { ...at, speed: past < o.aheadMs ? Math.hypot(told.vx, told.vz) : 0 };
    },
    /** ms since the last news */
    age: now => told ? now - told.now : Infinity,
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { FOLLOW_DEFAULTS, createSender, createFollower });
P.parts.follow = '0.39.0';
})();
