/* The weather of a real place, server side (Cloudflare Pages Functions or a Worker, with a D1 database): the wind and the waves of a piece of sea,
 * the air and the snow on a piece of land, out of Open-Meteo (https://open-meteo.com). The players ask this; only this asks outside, about once an
 * hour for each square of the map, whatever the number of players. The browser half is src/net/weather.js.
 *
 *   import { guard } from '../_lib/partmoor-guard.js'; import { weather } from '../_lib/partmoor-weather.js';
 *   export async function onRequestGet({ request, env }) {
 *     const no = await guard(request, env.DB, { game: 'my-game', what: 'weather', perMinute: 30, perDay: 10000 }); if (no) return no;
 *     return weather(request, env.DB, { game: 'my-game', allow: (lat, lon) => lat > 21 && lat < 26.5 && lon > 118 && lon < 123 });
 *   }
 *
 * GET ?kind=sea&lat=22.7&lon=121.5 or ?kind=land&lat=23.45&lon=120.95. The answer is always 200 when the question is in order:
 *   {kind, live: true, at, lat, lon, values, source}     at = the hour the numbers are for (ms), lat and lon = the square they came from
 *   {kind, live: false, why, again}                      why: 'off' no database, 'busy' somebody is asking just now, 'down' no answer from outside, 'full' today's
 *                                                        share is used up, 'none' no such numbers here; again = seconds until it is worth asking again
 * values, sea:  windSpeed m/s and gust m/s at 10 m, windFrom, waveHeight m, swellHeight m, swellPeriod s (the peak; the mean where the model has no peak), swellFrom,
 *               windWaveHeight m, windWavePeriod s, windWaveFrom. Directions are where it COMES FROM: 0 north, 90 east, clockwise
 * values, land: temperature °C at the height `elevation` m, snowDepth m, snowfall cm in the last hour, freezingHeight m above the sea
 * A number the model does not have is null.
 *
 * Open-Meteo without a key is for non-commercial use only (no advertisements, no subscriptions), under 10,000 calls a day; the data is CC BY 4.0 and its
 * source has to be shown. See docs/net.md. No key is kept here and nothing about the player is stored or passed on: outside sees only the square. */

export const WEATHER_LIMITS = {
  outsidePerDay: 2000,   // calls outside a day, all players together, days in UTC. Every game of one Cloudflare account shares Open-Meteo's 10,000
  freshMs: 3600000,      // numbers younger than this are not asked for again
  staleMs: 10800000,     // when outside does not answer, numbers up to this old are still given
  restMs: 600000,        // after a failure nothing is asked outside for so long, for any place
  noneMs: 604800000,     // a place without waves (inland) is not looked at again for so long
  timeoutMs: 8000,       // one question altogether, the search for the open sea too
  keepDays: 30,          // squares nobody asks for are forgotten after this
  cell: { sea: .1, land: .05 },   // size of a square, degrees. The models are 5 to 25 km coarse. The browser half rounds the same way
  rings: 3,              // near a coast the square may be land to the wave model: look so many squares outward, in eight directions
};
export const WEATHER_SOURCE = { text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/', licence: 'https://creativecommons.org/licenses/by/4.0/' };
const SEA = 'https://marine-api.open-meteo.com/v1/marine', LAND = 'https://api.open-meteo.com/v1/forecast', DAY = 864e5, ready = new WeakSet();
// At most ten names in one call: more is counted as more than one call
const WAVES = { waveHeight: 'wave_height', swellHeight: 'swell_wave_height', swellPeriod: 'swell_wave_peak_period', swellMean: 'swell_wave_period', swellFrom: 'swell_wave_direction', windWaveHeight: 'wind_wave_height', windWavePeriod: 'wind_wave_period', windWaveFrom: 'wind_wave_direction' };
const WIND = { windSpeed: 'wind_speed_10m', windFrom: 'wind_direction_10m', gust: 'wind_gusts_10m' };
const AIR = { temperature: 'temperature_2m', snowDepth: 'snow_depth', snowfall: 'snowfall', freezingHeight: 'freezing_level_height' };
const TABLES = [
  'CREATE TABLE IF NOT EXISTS pm_weather(key TEXT PRIMARY KEY,at INTEGER NOT NULL,rest INTEGER NOT NULL,data TEXT NOT NULL) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS pm_day(name TEXT NOT NULL,day TEXT NOT NULL,n INTEGER NOT NULL,PRIMARY KEY(name,day)) WITHOUT ROWID',   // the one of the guard
];
const json = (o, seconds, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? `public, max-age=${Math.max(1, Math.ceil(seconds))}` : 'no-store' } });
const tidy = x => Math.round(x * 1e4) / 1e4, square = (x, size) => tidy(Math.round(x / size) * size), around = lon => tidy(((lon + 180) % 360 + 360) % 360 - 180);
class Stop extends Error { constructor(why, restMs = 0) { super(why); this.why = why; this.restMs = restMs; } }

/** Takes `cost` calls out of today's share, in one step, so the share is never passed however many copies of the Worker run. */
async function spend(db, c, now, cost) {
  const day = new Date(now).toISOString().slice(0, 10), name = `${c.game}/weather-outside`, full = new Stop('full', (Math.floor(now / DAY) + 1) * DAY - now);
  if (cost > c.outsidePerDay) throw full;
  const row = (await db.prepare('INSERT INTO pm_day(name,day,n) VALUES(?1,?2,?3) ON CONFLICT(name,day) DO UPDATE SET n=n+?3 WHERE n+?3<=?4 RETURNING n').bind(name, day, cost, c.outsidePerDay).all()).results[0];
  if (!row) throw full;
  if (row.n === cost) {   // the first of the day tidies up
    await db.prepare('DELETE FROM pm_day WHERE name=?1 AND day<?2').bind(name, new Date(now - 14 * DAY).toISOString().slice(0, 10)).run();
    await db.prepare('DELETE FROM pm_weather WHERE at<?1 AND rest<?2').bind(now - c.keepDays * DAY, now).run();
  }
}

/** One request outside for one or several squares. @returns [{at, elevation, values}], one for each square, in order */
async function outside(c, db, now, signal, url, names, cells, more = {}) {
  await spend(db, c, now, cells.length);
  const q = new URLSearchParams({ latitude: cells.map(x => x[0]).join(), longitude: cells.map(x => x[1]).join(), hourly: Object.values(names).join(), forecast_hours: 1, timeformat: 'unixtime', ...more, ...(c.key && { apikey: c.key }) });
  let r, said; try { r = await c.fetch(`${url}?${q}`, { signal }); said = await r.json(); } catch { throw new Stop('down', c.restMs); }
  if (r.status === 400 && /no data/i.test(said?.reason)) return cells.map(() => ({ at: null, elevation: null, values: {} }));
  if (!r.ok || said?.error) throw new Stop('down', c.restMs);
  const list = Array.isArray(said) ? said : [said]; if (list.length !== cells.length) throw new Stop('down', c.restMs);
  return list.map(one => {
    const h = one?.hourly, times = Array.isArray(h?.time) ? h.time : []; if (!times.length) throw new Stop('down', c.restMs);
    let i = 0; times.forEach((t, k) => { if (Math.abs(t * 1000 - now) < Math.abs(times[i] * 1000 - now)) i = k; });   // the hour nearest to now, if more than one came
    if (!(Math.abs(times[i] * 1000 - now) < c.staleMs)) throw new Stop('down', c.restMs);
    return { at: times[i] * 1000, elevation: number(one.elevation), values: Object.fromEntries(Object.entries(names).map(([k, name]) => [k, number(h[name]?.[i])])) };
  });
}
const number = x => typeof x === 'number' && Number.isFinite(x) ? x : null;

async function askLand(c, db, now, signal, lat, lon) {
  const [a] = await outside(c, db, now, signal, c.landUrl, AIR, [[lat, lon]]);
  return a.values.temperature === null || a.values.temperature === undefined ? null : { lat, lon, at: a.at, values: { elevation: a.elevation, ...a.values } };
}
/** The nearest square with waves: the one found before, else this one, else outward ring by ring, a whole ring in one request. */
async function findWaves(c, db, now, signal, lat, lon, before) {
  const has = a => typeof a.values.waveHeight === 'number', ask = cells => outside(c, db, now, signal, c.seaUrl, WAVES, cells, { cell_selection: 'sea' });
  for (const cell of before && String(before) !== String([lat, lon]) ? [before, [lat, lon]] : [[lat, lon]]) { const [a] = await ask([cell]); if (has(a)) return { ...a, cell }; }
  const wide = Math.max(.05, Math.cos(lat * Math.PI / 180));   // a degree of longitude is shorter than one of latitude
  for (let ring = 1; ring <= c.rings; ring++) {
    const cells = []; for (const [y, x] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const d = ring * c.cell.sea, to = tidy(lat + y * d); if (Math.abs(to) <= 90) cells.push({ far: Math.hypot(y, x * wide), at: [to, around(lon + x * d)] }); }
    cells.sort((a, b) => a.far - b.far); const got = await ask(cells.map(x => x.at)), i = got.findIndex(has); if (i >= 0) return { ...got[i], cell: cells[i].at };
  }
  return null;
}
async function askSea(c, db, now, signal, lat, lon, before) {
  const w = await findWaves(c, db, now, signal, lat, lon, before); if (!w) return null;
  const [a] = await outside(c, db, now, signal, c.landUrl, WIND, [w.cell], { wind_speed_unit: 'ms', cell_selection: 'sea' }), { swellMean, ...waves } = w.values;
  return { lat: w.cell[0], lon: w.cell[1], at: w.at, values: { ...a.values, ...waves, swellPeriod: waves.swellPeriod ?? swellMean } };
}

/**
 * @param {object} db   D1 database, required: the numbers are kept there and the calls are counted there. Without one nothing is asked outside
 * @param {object} cfg  WEATHER_LIMITS plus game (required), allow(lat, lon, kind) => false for places the game does not have (so that strangers cannot use
 *   the address for the whole world), and for a paid plan key, seaUrl, landUrl (the key out of an encrypted environment variable, never in the code)
 */
export async function weather(request, db, cfg) {
  const c = { seaUrl: SEA, landUrl: LAND, fetch: (...a) => fetch(...a), ...WEATHER_LIMITS, ...cfg, cell: { ...WEATHER_LIMITS.cell, ...cfg?.cell } }, now = Date.now(), no = (error, status = 400) => json({ error }, 0, status);
  if (!c.game) throw new Error('weather: game is missing');
  if (request.method !== 'GET') return no('method', 405);
  const q = new URL(request.url).searchParams, kind = q.get('kind'), read = (k, most) => { const t = q.get(k), x = Number(t); return t && t.length < 24 && Math.abs(x) <= most ? x : NaN; };
  if (kind !== 'sea' && kind !== 'land') return no('kind');
  const lat = square(read('lat', 90), c.cell[kind]), lon = around(square(read('lon', 180), c.cell[kind])); if (!Number.isFinite(lat + lon)) return no('place');
  if (c.allow && !c.allow(lat, lon, kind)) return no('place', 403);
  const key = `${c.game}/${kind}/${lat}/${lon}`, all = `${c.game}/*`, give = d => json({ kind, live: true, at: d.at, lat: d.lat, lon: d.lon, values: d.values, source: WEATHER_SOURCE }, Math.max(60, (d.asked + c.freshMs - Date.now()) / 1000)), not = (why, ms) => { const again = Math.max(5, Math.ceil(ms / 1000)); return json({ kind, live: false, why, again }, Math.min(again, 600)); };
  if (!db) return not('off', DAY);
  let old = null; const fallBack = (why, ms) => old?.values && now - old.asked < c.staleMs ? give(old) : not(why, ms);
  try {
    if (!ready.has(db)) { await db.batch(TABLES.map(t => db.prepare(t))); ready.add(db); }
    const { results } = await db.prepare('SELECT key,at,rest,data FROM pm_weather WHERE key IN (?1,?2)').bind(key, all).all(), mine = results.find(r => r.key === key), everyone = results.find(r => r.key === all);
    if (mine?.data) old = { ...JSON.parse(mine.data), asked: mine.at };
    if (old?.values && now - old.asked < c.freshMs) return give(old);
    if (old && !old.values && now - old.asked < c.noneMs) return not('none', old.asked + c.noneMs - now);
    if (everyone?.rest > now) return fallBack(everyone.data, everyone.rest - now);
    // one asks for all: whoever gets the row goes, the others take what there is. Should that one die, the row is free again after twice the time
    const turn = (await db.prepare("INSERT INTO pm_weather(key,at,rest,data) VALUES(?1,0,?2,'') ON CONFLICT(key) DO UPDATE SET rest=?2 WHERE rest<=?3 RETURNING key").bind(key, now + 2 * c.timeoutMs, now).all()).results.length;
    if (!turn) return fallBack('busy', 5000);
    const signal = AbortSignal.timeout(c.timeoutMs);
    let got; try { got = kind === 'sea' ? await askSea(c, db, now, signal, lat, lon, old?.values && [old.lat, old.lon]) : await askLand(c, db, now, signal, lat, lon); } catch (e) {
      if (!(e instanceof Stop)) throw e;
      // one failure is enough for all places: asking on for the next one would only make it worse
      await db.batch([db.prepare('INSERT INTO pm_weather(key,at,rest,data) VALUES(?1,?2,?3,?4) ON CONFLICT(key) DO UPDATE SET at=?2,rest=?3,data=?4').bind(all, now, now + e.restMs, e.why), db.prepare('UPDATE pm_weather SET rest=0 WHERE key=?1').bind(key)]);
      return fallBack(e.why, e.restMs);
    }
    await db.prepare('UPDATE pm_weather SET at=?2,rest=0,data=?3 WHERE key=?1').bind(key, now, JSON.stringify(got || {})).run();
    return got ? give({ ...got, asked: now }) : not('none', c.noneMs);
  } catch { return fallBack('down', c.restMs); }   // the database is out: without its count nothing may be asked outside
}
