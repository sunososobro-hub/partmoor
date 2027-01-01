/* partmoor 0.44.0 room | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* Online rooms, browser side. Pairs with server/room.js. Connects with a short code, comes back by itself after a dropped line,
 * and keeps a clock that is the same for everybody. */

const ROOM_DEFAULTS = {
  url: '/room',
  retryMs: [500, 1000, 2000, 4000, 8000],   // waits between tries; after the last one it gives up
  steadyMs: 5000,                           // only a line that held for so long gives all the tries back: let in and dropped at once must not go on for ever
  pingMs: 10000, deadMs: 25000,             // no answer for this long = the line is dead, even if the browser has not noticed
};
const PROTOCOL = 'partmoor-room-1', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A code people can read to each other: no letters that look alike. */
function makeCode(length = 4) { let s = ''; while (s.length < length) for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) if (b < LETTERS.length * 8 && s.length < length) s += LETTERS[b % LETTERS.length]; return s; }   // b < 248: every letter equally likely
/** What somebody typed -> a code, or '' */
function cleanCode(s) { const c = String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length >= 4 && c.length <= 12 && [...c].every(x => LETTERS.includes(x)) ? c : ''; }

/**
 * @param {object} o  ROOM_DEFAULTS plus
 *   code     from makeCode() or cleanCode()
 *   create   true to open this room, false to join it
 *   on       {ready(room), players(room), message(data, from), waiting(tries), closed(why)}
 *            closed: 'none' no such room, 'full', 'shut' already playing, 'taken' the code is in use (make another), 'old' the page must be reloaded,
 *            'busy' no more rooms today or too many at once, 'idle' nobody did anything for long, 'flood' sent too much,
 *            'kicked', 'moved' opened in another tab, 'lost' could not get back in, 'bye' you left
 * @returns room {id, host, isHost, players: [[id, online]], max, now(), send(data, to), shut(on), kick(id), leave()}
 *   send: to = 'others' (default), 'all' (you too, in the same order as everybody), 'host', or a player's number
 */
function createRoom(opts) {
  const o = { ...ROOM_DEFAULTS, ...opts }, on = o.on || {}, WS = o.WebSocket || globalThis.WebSocket, slot = 'partmoor-room-' + o.code, store = o.storage ?? (() => { try { return sessionStorage; } catch { return null; } })();
  const address = new URL(o.url, globalThis.location?.href || 'http://localhost/'); address.protocol = address.protocol.replace('http', 'ws'); address.searchParams.set('room', o.code);
  const remember = v => { try { v ? store?.setItem(slot, v) : store?.removeItem(slot); } catch { /* blocked: a reload loses the seat, nothing else */ } };
  let ws = null, key = null, tries = 0, over = false, heard = 0, since = 0, timer = 0, beat = 0, offset = 0, best = Infinity, ready = false;
  try { key = store?.getItem(slot) || null; } catch { /* blocked */ }
  const room = { id: 0, host: 0, max: 0, closed: false, players: [], shutOut: false,
    code: o.code, get isHost() { return room.id !== 0 && room.id === room.host; }, get online() { return ws?.readyState === 1 && ready; },
    /** the server's clock, in ms: the same moment for everybody */
    now: () => Date.now() + offset,
    send(d, to = 'others') { if (!room.online) return false; ws.send(JSON.stringify({ t: 'msg', to, d })); return true; },
    shut(on = true) { if (room.online) ws.send(JSON.stringify({ t: 'shut', on })); }, kick(id) { if (room.online) ws.send(JSON.stringify({ t: 'kick', id })); },
    leave() { if (room.online) ws.send('{"t":"bye"}'); end('bye'); } };
  function end(why) { if (over) return; over = true; room.closed = true; clearTimeout(timer); clearInterval(beat); if (why !== 'lost' && why !== 'moved') remember(null); const w = ws; ws = null; try { w?.close(); } catch { /* already */ } on.closed?.(why); }
  function again() { if (over) return; if (ready && performance.now() - since >= o.steadyMs) tries = 0; ready = false; clearInterval(beat); if (tries >= o.retryMs.length) return end('lost'); const wait = o.retryMs[tries++]; on.waiting?.(tries); timer = setTimeout(connect, wait * (.8 + Math.random() * .4)); }
  function take(m) { room.host = m.host; room.max = m.max; room.players = m.players; room.shutOut = m.shut; }
  const askTime = () => ws?.readyState === 1 && ws.send(JSON.stringify({ t: 'time', c: performance.now() }));
  function connect() {
    // once in, the seat's key is enough; asking for a new room again would find our own old one
    if (o.create && !key) address.searchParams.set('new', '1'); else address.searchParams.delete('new');
    const w = ws = new WS(address.href, key ? [PROTOCOL, 'key.' + key] : [PROTOCOL]), mine = f => e => { if (ws === w && !over) f(e); };
    heard = performance.now();
    w.onmessage = mine(e => {
      heard = performance.now(); if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'msg') return on.message?.(m.d, m.from);
      if (m.t === 'time') { const trip = performance.now() - m.c; if (trip < best) { best = trip; offset = m.s + trip / 2 - Date.now(); } return; }
      if (m.t === 'who') { take(m); return on.players?.(room); }
      if (m.t === 'no') { if (m.why === 'none' && key && !room.id) { key = null; remember(null); if (o.create) { ws = null; try { w.close(); } catch { /* already */ } return connect(); } } return end(m.why); }   // a remembered seat in a room that is long gone
      if (m.t === 'hi') { const first = !room.id; key = m.key; remember(key); room.id = m.id; take(m); if (best === Infinity) offset = m.now - Date.now(); since = performance.now(); ready = true; askTime(); setTimeout(askTime, 400); (first ? on.ready : on.back || on.players)?.(room); }
    });
    w.onclose = mine(e => { if (e.code === 4001) return end('moved'); if (e.code === 4002) return end('kicked'); if (e.code === 4003) return end('idle'); if (e.code === 4004) return end('flood'); if (e.code === 4005) return end('busy'); ws = null; again(); });
    clearInterval(beat); beat = setInterval(() => { if (ws !== w) return; if (performance.now() - heard > o.deadMs) { ws = null; try { w.close(); } catch { /* already */ } again(); } else if (w.readyState === 1) w.send('ping'); }, o.pingMs);
  }
  connect(); return room;
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { ROOM_DEFAULTS, makeCode, cleanCode, createRoom });
P.parts.room = '0.44.0';
})();
