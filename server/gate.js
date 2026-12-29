/* The gate of the online rooms: one Durable Object that gives out the requests of the day, so that a game on a free plan cannot use more than its share,
 * whatever anybody sends. Rooms draw requests from it in lumps (server/room.js, `gate`); when it says no, the room closes and the game goes on alone.
 * It also adds up anonymous numbers for every day: how many rooms, how long, how many messages. No addresses, no names, no room codes in the numbers.
 *
 *   import { DurableObject } from 'cloudflare:workers'; import { gateClass, readUsage } from './partmoor-gate.js';
 *   export class Gate extends gateClass(DurableObject, { perDay: 15000, rooms: 20 }) {}
 *   in fetch:  if (path === '/usage') return readUsage(env.GATE);
 *
 * Counted as Cloudflare bills (looked up 2026-12-29): a connection, an alarm and a call between objects are one request each, 20 messages are one.
 */

export const GATE_LIMITS = {
  perDay: 15000,      // requests to Durable Objects a day, all rooms together (the free plan has 100,000 for the whole account)
  rooms: 20,          // rooms open at once
  lump: 100,          // requests a room draws at a time: 2,000 messages. What is left comes back when the room closes
  enter: 6,           // what one person coming in costs besides messages: the gate, the room, its alarms, giving back
  leaseMs: 1800000,   // a room that is not heard of for this long no longer counts as open
  days: 30,           // how many days of numbers are kept
};

/** @param Base  DurableObject from 'cloudflare:workers'  @param {object} limits  GATE_LIMITS to change */
export function gateClass(Base, limits = {}) {
  const L = { ...GATE_LIMITS, ...limits }, empty = () => ({ used: 0, in: 0, no: 0, rooms: 0, shared: 0, msgs: 0, sec: 0 });
  return class Gate extends Base {
    constructor(ctx, env) { super(ctx, env); this.open = {}; this.days = {}; ctx.blockConcurrencyWhile(async () => { const s = await ctx.storage.get('gate'); if (s) { this.open = s.open; this.days = s.days; } }); }
    today() { const d = new Date().toISOString().slice(0, 10); if (!this.days[d]) { this.days[d] = empty(); for (const k of Object.keys(this.days).sort().slice(0, -L.days)) delete this.days[k]; } return this.days[d]; }
    save() { return this.ctx.storage.put('gate', { open: this.open, days: this.days }); }
    async fetch(request) {
      const u = new URL(request.url), q = k => u.searchParams.get(k), n = k => Math.max(0, Math.min(1e7, Number(q(k)) || 0)), code = q('room'), now = Date.now(), t = this.today(), say = o => Response.json(o);
      if (u.pathname === '/usage') return say({ perDay: L.perDay, open: Object.values(this.open).filter(x => x > now).length, days: this.days });
      for (const [k, until] of Object.entries(this.open)) if (until <= now) delete this.open[k];
      if (u.pathname === '/free') { delete this.open[code]; t.used = Math.max(0, t.used - n('left')); t.msgs += n('msgs'); t.sec += Math.round(n('ms') / 1000); t.rooms++; if (n('most') > 1) t.shared++; await this.save(); return say({ ok: true }); }
      const cost = u.pathname === '/take' ? L.lump : L.enter, fresh = u.pathname === '/enter' && q('new') === '1' && !this.open[code];
      // a whole lump must still be there for somebody new, or the room would close at the first word
      const day = t.used + cost + (u.pathname === '/enter' ? L.lump : 0) > L.perDay, ok = !day && !(fresh && Object.keys(this.open).length >= L.rooms);
      if (!ok) { t.no++; if (t.no % 20 === 1) await this.save(); return say({ ok: false, day }); }   // day: nobody gets in before tomorrow; without it only a new room is refused
      t.used += cost; if (u.pathname === '/enter') t.in++; if (fresh || this.open[code]) this.open[code] = now + L.leaseMs; await this.save();
      return say({ ok: true, n: cost });
    }
  };
}

let last = null, lastAt = 0;
/** The numbers as JSON for anybody to read. Asked for again within a minute, the same answer is given without waking the gate. */
export async function readUsage(namespace, maxAgeMs = 60000) {
  if (!last || Date.now() - lastAt > maxAgeMs) { lastAt = Date.now(); try { last = await namespace.get(namespace.idFromName('gate')).fetch('https://gate/usage').then(r => r.text()); } catch { return new Response('{}', { status: 503 }); } }
  return new Response(last, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*' } });
}
