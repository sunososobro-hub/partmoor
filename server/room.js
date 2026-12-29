/* Online rooms, server side: a Cloudflare Worker with one Durable Object per room. It passes messages on and knows who is in; it does not
 * play the game. Everybody gets the messages in the same order, the sender included if he asks for it, so either one player's browser runs the game
 * ("host") or all of them run the same steps.
 * A player who drops out keeps his seat for a while and comes back to it with the same number. Nothing personal is kept, and an empty room deletes itself.
 *
 *   import { DurableObject } from 'cloudflare:workers'; import { enterRoom, roomClass } from './partmoor-room.js';
 *   export class Room extends roomClass(DurableObject, { max: 8 }) {}
 *   export default { fetch: (req, env) => new URL(req.url).pathname === '/room' ? enterRoom(req, env.ROOM, { origins: ['https://my-game.example'] }) : new Response('', { status: 404 }) };
 */

export const PROTOCOL = 'partmoor-room-1';
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no I, L, O, 0, 1: people read codes to each other
export const ROOM_LIMITS = {
  max: 8,             // seats
  keepMs: 60000,      // how long the seat of somebody who dropped out stays his
  message: 16384,     // characters in one message
  perSecond: 60,      // messages one player may send; the host may send this many for every seat
};
const codeOk = c => typeof c === 'string' && c.length >= 4 && c.length <= 12 && [...c].every(x => CODE_LETTERS.includes(x));

/**
 * The door: checks the address and hands over to the room.
 * @param {{origins: string[], guard?: (request) => Promise<Response|null>}} o  origins: pages that may connect, or ['*']. The page's own server is
 *   always allowed. guard: asked last, before a room is woken; what it answers is sent instead (server/guard.js: so many a minute and a day)
 */
export async function enterRoom(request, namespace, { origins = [], guard } = {}) {
  const u = new URL(request.url), from = request.headers.get('origin') || '', code = u.searchParams.get('room') || '';
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('websocket only', { status: 426 });
  if (!codeOk(code)) return new Response('bad room code', { status: 400 });
  if (!origins.includes('*') && !origins.includes(from) && from !== u.origin) return new Response('origin', { status: 403 });
  const no = await guard?.(request); if (no) return no;
  return namespace.get(namespace.idFromName(code)).fetch(request);
}

/** @param Base  DurableObject from 'cloudflare:workers'  @param {object} limits  ROOM_LIMITS to change */
export function roomClass(Base, limits = {}) {
  const L = { ...ROOM_LIMITS, ...limits };
  return class Room extends Base {
    constructor(ctx, env) {
      super(ctx, env); this.rate = new Map(); this.seats = []; this.shut = false;
      ctx.blockConcurrencyWhile(async () => { const s = await ctx.storage.get('room'); if (s) { this.seats = s.seats; this.shut = s.shut; } });
      ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('ping', 'pong'));   // answered without waking the room
    }
    /** seat = {id, key, left}; left = when he dropped out, 0 = here */
    socket(id) { return this.ctx.getWebSockets().find(w => w.readyState === 1 && w.deserializeAttachment()?.id === id); }
    seatOf(ws) { const a = ws.deserializeAttachment(); return a && this.seats.find(s => s.id === a.id && s.key === a.key); }
    /** Whoever has been in longest. He stays host while his seat is kept, so a short drop does not hand the game to somebody else. */
    host() { return this.seats[0]?.id ?? 0; }
    async save() {
      if (!this.seats.length) { this.shut = false; this.rate.clear(); await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return; }
      await this.ctx.storage.put('room', { seats: this.seats, shut: this.shut });
      const gone = this.seats.filter(s => s.left).map(s => s.left + L.keepMs); if (gone.length) await this.ctx.storage.setAlarm(Math.min(...gone)); else await this.ctx.storage.deleteAlarm();
    }
    post(ws, m) { try { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch { /* gone; webSocketClose follows */ } }
    who() { return { t: 'who', host: this.host(), max: L.max, shut: this.shut, players: this.seats.map(s => [s.id, s.left ? 0 : 1]) }; }
    tellAll(m, except) { const s = JSON.stringify(m); for (const w of this.ctx.getWebSockets()) if (w !== except && w.readyState === 1 && this.seatOf(w)) this.post(w, s); }

    async fetch(request) {
      const want = (request.headers.get('sec-websocket-protocol') || '').split(',').map(x => x.trim()), key = want.find(x => x.startsWith('key.'))?.slice(4), create = new URL(request.url).searchParams.get('new') === '1';
      const [client, ws] = Object.values(new WebSocketPair()), headers = want[0] ? { 'sec-websocket-protocol': want[0] } : {}, answer = () => new Response(null, { status: 101, webSocket: client, headers });
      if (await this.expire()) this.tellAll(this.who());   // the alarm will find nothing left to tell them
      let seat = key && this.seats.find(s => s.key === key);
      const no = want[0] !== PROTOCOL ? 'old' : seat ? '' : create ? (this.seats.length ? 'taken' : '') : !this.seats.length ? 'none' : this.shut ? 'shut' : this.seats.length >= L.max ? 'full' : '';
      if (no) { ws.accept(); this.post(ws, { t: 'no', why: no }); ws.close(4000, no); return answer(); }
      if (seat) { const old = this.socket(seat.id); if (old) { old.serializeAttachment(null); old.close(4001, 'moved'); } seat.left = 0; }   // the same player in a new tab, or before the old line was noticed dead
      else { const id = 1 + Math.max(0, ...this.seats.map(s => s.id)); seat = { id, key: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), left: 0 }; this.seats.push(seat); }
      this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ id: seat.id, key: seat.key }); await this.save();
      this.post(ws, { ...this.who(), t: 'hi', id: seat.id, key: seat.key, now: Date.now() }); this.tellAll(this.who(), ws); return answer();
    }

    async webSocketMessage(ws, raw) {
      const seat = this.seatOf(ws); if (!seat || typeof raw !== 'string' || raw.length > L.message) return;
      const now = Date.now(), sec = Math.floor(now / 1000), r = this.rate.get(seat.id), host = this.host() === seat.id;
      if (!r || r.sec !== sec) this.rate.set(seat.id, { sec, n: 1 }); else if (++r.n > L.perSecond * (host ? L.max : 1)) return;
      let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
      if (m.t === 'time') return this.post(ws, { t: 'time', c: m.c, s: now });
      if (m.t === 'bye') { ws.serializeAttachment(null); ws.close(1000, 'bye'); return this.drop(seat, true); }
      if (m.t === 'shut' && host) { this.shut = !!m.on; await this.save(); return this.tellAll(this.who()); }   // nobody new after the game has begun; old players may still return
      if (m.t === 'kick' && host && m.id !== seat.id) { const s = this.seats.find(x => x.id === m.id), w = s && this.socket(s.id); if (w) { w.serializeAttachment(null); w.close(4002, 'kicked'); } return s && this.drop(s, true); }
      if (m.t !== 'msg') return;
      const out = { t: 'msg', from: seat.id, d: m.d }, to = m.to === 'host' ? this.host() : m.to;
      if (to === 'all') this.tellAll(out); else if (to === 'others' || to === undefined) this.tellAll(out, ws); else { const w = this.socket(to); if (w) this.post(w, out); }
    }
    webSocketClose(ws) { return this.lost(ws); }
    webSocketError(ws) { return this.lost(ws); }
    async lost(ws) { const s = this.seatOf(ws); ws.serializeAttachment(null); try { ws.close(); } catch { /* already */ } if (s && !this.socket(s.id)) await this.drop(s, false); }
    async drop(seat, forGood) {
      if (forGood) this.seats = this.seats.filter(s => s !== seat); else seat.left = Date.now();
      await this.save(); this.tellAll(this.who());
    }
    async expire() { const t = Date.now(), keep = this.seats.filter(s => !s.left || t - s.left < L.keepMs); if (keep.length === this.seats.length) return false; this.seats = keep; await this.save(); return true; }
    async alarm() { if (await this.expire()) this.tellAll(this.who()); else if (this.seats.length) await this.save(); }
  };
}
