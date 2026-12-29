/* Online rooms, server side: a Cloudflare Worker with one Durable Object per room. It passes messages on and knows who is in; it does not
 * play the game. Everybody gets the messages in the same order, the sender included if he asks for it, so either one player's browser runs the game
 * ("host") or all of them run the same steps.
 * A player who drops out keeps his seat for a while and comes back to it with the same number. Nothing personal is kept, and an empty room deletes itself.
 *
 *   import { DurableObject } from 'cloudflare:workers'; import { enterRoom, roomClass } from './partmoor-room.js';
 *   export class Room extends roomClass(DurableObject, { max: 8 }) {}
 *   export default { fetch: (req, env) => new URL(req.url).pathname === '/room' ? enterRoom(req, env.ROOM, { origins: ['https://my-game.example'] }) : new Response('', { status: 404 }) };
 *
 * On a free plan add a gate (server/gate.js): one object that gives out the requests of the day. No answer, no room, so nothing goes over it:
 *   export class Room extends roomClass(DurableObject, { max: 2, idleMs: 600000, strikes: 3, gate: env => env.GATE }) {}
 *   enterRoom(req, env.ROOM, { origins, gate: env.GATE })
 */

export const PROTOCOL = 'partmoor-room-1';
export const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no I, L, O, 0, 1: people read codes to each other
export const ROOM_LIMITS = {
  max: 8,             // seats
  keepMs: 60000,      // how long the seat of somebody who dropped out stays his
  message: 16384,     // characters in one message
  perSecond: 60,      // messages one player may send; the host may send this many for every seat
  idleMs: 0,          // nobody has sent a message for this long: everybody out, the room is gone. 0 = never
  strikes: 0,         // this many seconds in a row over `perSecond` and he is put out. 0 = the extra messages are only dropped
  gate: null,         // env => the namespace of the gate that gives out requests (server/gate.js)
};
/** why a socket was closed for good; the browser part does not try again */
export const CLOSED = { moved: 4001, kicked: 4002, idle: 4003, flood: 4004, busy: 4005 };
const askGate = (ns, path) => ns.get(ns.idFromName('gate')).fetch('https://gate' + path).then(r => r.json());
const door = { busy: 0, ip: new Map() };   // of this copy of the Worker only: keeps a crowd at a shut door from costing anything
const codeOk = c => typeof c === 'string' && c.length >= 4 && c.length <= 12 && [...c].every(x => CODE_LETTERS.includes(x));

/**
 * The door: checks the address and hands over to the room.
 * @param {{origins: string[], gate: object, perIp: number, busyMs: number}} o  origins: pages that may connect, or ['*']. The page's own server is always allowed.
 *   gate: namespace of server/gate.js. With it one address may knock `perIp` times a minute (kept in memory, never written), and that the day is used up is remembered for `busyMs`
 */
export async function enterRoom(request, namespace, { origins = [], gate = null, perIp = 20, busyMs = 30000 } = {}) {
  const u = new URL(request.url), from = request.headers.get('origin') || '', code = u.searchParams.get('room') || '';
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('websocket only', { status: 426 });
  if (!codeOk(code)) return new Response('bad room code', { status: 400 });
  if (!origins.includes('*') && !origins.includes(from) && from !== u.origin) return new Response('origin', { status: 403 });
  if (gate) {
    const now = Date.now(), minute = Math.floor(now / 60000), ip = request.headers.get('cf-connecting-ip') || '';
    if (door.minute !== minute) { door.minute = minute; door.ip.clear(); }
    const n = (door.ip.get(ip) || 0) + 1; door.ip.set(ip, n);
    if (n > perIp || now < door.busy) return refuse(request, 'busy');
    let a = { ok: false, day: true }; try { a = await askGate(gate, `/enter?room=${code}&new=${u.searchParams.get('new') === '1' ? 1 : 0}`); } catch { /* the day's free requests are gone: every call fails */ }
    if (!a.ok) { if (a.day) door.busy = now + busyMs; return refuse(request, 'busy'); }
  }
  return namespace.get(namespace.idFromName(code)).fetch(request);
}
/** A browser cannot read why a WebSocket was turned away, so it is let in, told, and shut out. */
function refuse(request, why) {
  const [client, ws] = Object.values(new WebSocketPair()), first = (request.headers.get('sec-websocket-protocol') || '').split(',')[0].trim();
  ws.accept(); ws.send(JSON.stringify({ t: 'no', why })); ws.close(4000, why); return new Response(null, { status: 101, webSocket: client, headers: first ? { 'sec-websocket-protocol': first } : {} });
}

/** @param Base  DurableObject from 'cloudflare:workers'  @param {object} limits  ROOM_LIMITS to change */
export function roomClass(Base, limits = {}) {
  const L = { ...ROOM_LIMITS, ...limits };
  return class Room extends Base {
    constructor(ctx, env) {
      super(ctx, env); this.rate = new Map(); this.seats = []; this.shut = false; this.use = null;
      ctx.blockConcurrencyWhile(async () => { const s = await ctx.storage.get('room'); if (s) { this.seats = s.seats; this.shut = s.shut; this.use = s.use ?? this.use; } });
      ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('ping', 'pong'));   // answered without waking the room
    }
    /** seat = {id, key, left}; left = when he dropped out, 0 = here */
    socket(id) { return this.ctx.getWebSockets().find(w => w.readyState === 1 && w.deserializeAttachment()?.id === id); }
    seatOf(ws) { const a = ws.deserializeAttachment(); return a && this.seats.find(s => s.id === a.id && s.key === a.key); }
    /** Whoever has been in longest. He stays host while his seat is kept, so a short drop does not hand the game to somebody else. */
    host() { return this.seats[0]?.id ?? 0; }
    async save() {
      if (!this.seats.length) { const u = this.use; this.use = null; if (u && L.gate) await this.ask(`/free?room=${u.code}&msgs=${u.got}&left=${Math.max(0, u.granted - Math.ceil(u.got / 20))}&ms=${Date.now() - u.since}&most=${u.most}`); this.shut = false; this.rate.clear(); await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return; }
      await this.ctx.storage.put('room', { seats: this.seats, shut: this.shut, ...this.use && { use: this.use } });
      const gone = this.seats.filter(s => s.left).map(s => s.left + L.keepMs); if (L.idleMs) gone.push(Math.max(this.heard() + L.idleMs, Date.now() + 1000)); if (gone.length) await this.ctx.storage.setAlarm(Math.min(...gone)); else await this.ctx.storage.deleteAlarm();
    }
    // What is counted is kept with the sockets, not in memory and not in the storage: it outlives the sleep and writes nothing.
    heard() { return Math.max(this.use?.at || 0, ...this.ctx.getWebSockets().map(w => w.deserializeAttachment()?.at || 0)); }
    ask(path) { return askGate(L.gate(this.env), path).catch(() => ({ ok: false })); }
    count(ws, now) {
      const a = ws.deserializeAttachment(); a.n = (a.n || 0) + 1; a.at = now; ws.serializeAttachment(a); if (!L.gate || !this.use || this.asking) return;
      if (this.requests() < this.use.granted) return;
      return this.asking = this.draw().finally(() => { this.asking = null; });
    }
    requests() { let n = this.use.got; for (const w of this.ctx.getWebSockets()) n += w.deserializeAttachment()?.n || 0; return Math.ceil(n / 20); }
    /** more may have come in while the gate was asked: again until it is enough */
    async draw() { while (this.use && this.requests() >= this.use.granted) { const r = await this.ask(`/take?room=${this.use.code}`); if (!this.use) return; if (!r.ok) return this.end('busy'); this.use.granted += r.n; await this.save(); } }
    /** a socket is going: what it has sent is added up */
    leave(ws) { const a = ws.deserializeAttachment(); if (a && this.use) { this.use.got += a.n || 0; this.use.at = Math.max(this.use.at, a.at || 0); } ws.serializeAttachment(null); }
    async end(why) { for (const w of this.ctx.getWebSockets()) { this.leave(w); try { w.close(CLOSED[why], why); } catch { /* already */ } } this.seats = []; await this.save(); }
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
      if (seat) { const old = this.socket(seat.id); if (old) { this.leave(old); old.close(4001, 'moved'); } seat.left = 0; }   // the same player in a new tab, or before the old line was noticed dead
      else { const id = 1 + Math.max(0, ...this.seats.map(s => s.id)); seat = { id, key: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), left: 0 }; this.seats.push(seat); }
      this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ id: seat.id, key: seat.key, at: Date.now() });
      this.use ??= { code: new URL(request.url).searchParams.get('room'), got: 0, granted: 0, since: Date.now(), at: 0, most: 0 }; this.use.most = Math.max(this.use.most, this.seats.length); await this.save();
      this.post(ws, { ...this.who(), t: 'hi', id: seat.id, key: seat.key, now: Date.now() }); this.tellAll(this.who(), ws); return answer();
    }

    async webSocketMessage(ws, raw) {
      const seat = this.seatOf(ws); if (!seat) return; const asked = this.count(ws, Date.now()); if (asked) await asked; if (!this.seats.includes(seat)) return;
      if (typeof raw !== 'string' || raw.length > L.message) return;
      const now = Date.now(), sec = Math.floor(now / 1000), r = this.rate.get(seat.id), host = this.host() === seat.id;
      if (!r || r.sec !== sec) this.rate.set(seat.id, { sec, n: 1, over: r?.sec === sec - 1 && r.hot ? r.over : 0 });
      else if (++r.n > L.perSecond * (host ? L.max : 1)) { if (!r.hot) { r.hot = true; if (++r.over >= L.strikes && L.strikes) { this.leave(ws); ws.close(CLOSED.flood, 'flood'); await this.drop(seat, true); } } return; }
      let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
      if (m.t === 'time') return this.post(ws, { t: 'time', c: m.c, s: now });
      if (m.t === 'bye') { this.leave(ws); ws.close(1000, 'bye'); return this.drop(seat, true); }
      if (m.t === 'shut' && host) { this.shut = !!m.on; await this.save(); return this.tellAll(this.who()); }   // nobody new after the game has begun; old players may still return
      if (m.t === 'kick' && host && m.id !== seat.id) { const s = this.seats.find(x => x.id === m.id), w = s && this.socket(s.id); if (w) { this.leave(w); w.close(4002, 'kicked'); } return s && this.drop(s, true); }
      if (m.t !== 'msg') return;
      const out = { t: 'msg', from: seat.id, d: m.d }, to = m.to === 'host' ? this.host() : m.to;
      if (to === 'all') this.tellAll(out); else if (to === 'others' || to === undefined) this.tellAll(out, ws); else { const w = this.socket(to); if (w) this.post(w, out); }
    }
    webSocketClose(ws) { return this.lost(ws); }
    webSocketError(ws) { return this.lost(ws); }
    async lost(ws) { const s = this.seatOf(ws); this.leave(ws); try { ws.close(); } catch { /* already */ } if (s && !this.socket(s.id)) await this.drop(s, false); }
    async drop(seat, forGood) {
      if (forGood) this.seats = this.seats.filter(s => s !== seat); else seat.left = Date.now();
      await this.save(); this.tellAll(this.who());
    }
    async expire() { const t = Date.now(), keep = this.seats.filter(s => !s.left || t - s.left < L.keepMs); if (keep.length === this.seats.length) return false; this.seats = keep; await this.save(); return true; }
    async alarm() { if (L.idleMs && this.seats.length && Date.now() - this.heard() >= L.idleMs) return this.end('idle'); if (await this.expire()) this.tellAll(this.who()); else if (this.seats.length) await this.save(); }
  };
}
