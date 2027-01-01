import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { weather, WEATHER_LIMITS, WEATHER_SOURCE } from '../server/weather.js'; import { guard } from '../server/guard.js';
import { createWeather, fetchFor, temperatureAt, WEATHER_DEFAULTS } from '../src/net/weather.js'; import { createOnline } from '../src/net/online.js';
import { fakeD1 } from './d1.js'; import { fakeOpenMeteo } from './openmeteo.js';

const HOUR = 36e5, real = Date.now;
/** A server of our own over a made up Open-Meteo. skip(ms) moves the clock */
async function setup(t, world = {}, cfg = {}) {
  const om = await fakeOpenMeteo(world), db = fakeD1(); let ahead = 0; Date.now = () => real() + ahead; t.after(() => { Date.now = real; om.close(); });
  const ask = async (q, more = {}) => { const r = await weather(new Request('https://t.test/api/weather?' + q), 'db' in more ? more.db : db, { game: 'g', seaUrl: om.seaUrl, landUrl: om.landUrl, ...cfg, ...more }); return { status: r.status, cache: r.headers.get('cache-control'), ...await r.json() }; };
  return { om, db, ask, world, skip: ms => { ahead += ms; }, calls: () => om.asked.reduce((n, a) => n + a.places.length, 0) };
}
const GREEN = 'kind=sea&lat=22.66&lon=121.49', YUSHAN = 'kind=land&lat=23.47&lon=120.9573';

test('server, all is well: the sea', async t => {
  const s = await setup(t), a = await s.ask(GREEN);
  assert.equal(a.status, 200); assert.equal(a.live, true); assert.deepEqual([a.lat, a.lon], [22.7, 121.5]); assert.ok(Math.abs(a.at - Date.now()) < HOUR); assert.deepEqual(a.source, WEATHER_SOURCE);
  assert.deepEqual(a.values, { windSpeed: 8.5, windFrom: 35, gust: 12, waveHeight: 1.9, swellHeight: 1.6, swellPeriod: 10.5, swellFrom: 95, windWaveHeight: .7, windWavePeriod: 3.8, windWaveFrom: 40 });
  const [sea, wind] = s.om.asked; assert.equal(s.om.asked.length, 2); assert.equal(sea.path, '/v1/marine'); assert.equal(sea.q.cell_selection, 'sea'); assert.equal(wind.path, '/v1/forecast'); assert.equal(wind.q.wind_speed_unit, 'ms', 'metres a second, not km/h');
  for (const { q } of s.om.asked) { assert.ok(q.hourly.split(',').length <= 10, 'more than ten names count as more than one call'); assert.equal(q.timeformat, 'unixtime'); assert.ok(!('apikey' in q)); }
});
test('server, all is well: a mountain', async t => {
  const s = await setup(t), a = await s.ask(YUSHAN);
  assert.deepEqual([a.live, a.lat, a.lon], [true, 23.45, 120.95]); assert.deepEqual(a.values, { elevation: 3100, temperature: -3.5, snowDepth: .25, snowfall: .7, freezingHeight: 3300 }); assert.equal(s.calls(), 1);
});
test('server: many players, one question outside an hour', async t => {
  const s = await setup(t), all = await Promise.all(Array.from({ length: 30 }, () => s.ask(GREEN))); assert.equal(s.calls(), 2, 'even when they all come at once');
  assert.ok(all.some(a => a.live)); assert.ok(all.every(a => a.live || a.why === 'busy'));
  for (const q of ['kind=sea&lat=22.7&lon=121.5', 'kind=sea&lat=22.74&lon=121.46']) assert.ok((await s.ask(q)).live); assert.equal(s.calls(), 2, 'the same square');
  s.skip(HOUR - 60000); await s.ask(GREEN); assert.equal(s.calls(), 2); s.skip(120000); assert.ok((await s.ask(GREEN)).live); assert.equal(s.calls(), 4);
  await s.ask('kind=sea&lat=22.9&lon=121.5'); assert.equal(s.calls(), 6);
});
test('server: the nearest hour counts, should more than one come', async t => { const s = await setup(t, { hours: 48 }), a = await s.ask(YUSHAN); assert.ok(a.values.temperature === -3.5 || a.values.temperature === 96.5); assert.ok(Math.abs(a.at - Date.now()) <= HOUR / 2); });

test('server, too slow: no answer, and outside is left alone for a while', async t => {
  const s = await setup(t, { slow: 400 }, { timeoutMs: 60 }), a = await s.ask(GREEN); assert.deepEqual([a.status, a.live, a.why, a.again], [200, false, 'down', 600]);
  const n = s.om.asked.length; for (let i = 0; i < 20; i++) await s.ask(i % 2 ? GREEN : `kind=land&lat=${20 + i}&lon=120`); assert.equal(s.om.asked.length, n, 'for no place, not only this one');
  s.world.slow = 0; s.skip(WEATHER_LIMITS.restMs + 1000); assert.ok((await s.ask(GREEN)).live);
});
for (const [name, world] of Object.entries({ 'an error': { status: 500, body: 'oops' }, 'asked too much': { status: 429, body: '{"error":true,"reason":"Daily API request limit exceeded."}' }, 'a page instead of numbers': { body: '<html>' }, 'an empty answer': { body: '{}' }, 'null': { body: 'null' } }))
  test(`server, ${name} from outside: one try, what we had is given until it is too old`, async t => {
    const s = await setup(t); assert.ok((await s.ask(GREEN)).live); Object.assign(s.world, world); s.skip(HOUR * 1.1); const n = s.om.asked.length;
    for (let i = 0; i < 5; i++) assert.ok((await s.ask(GREEN)).live, 'an hour old is good enough'); assert.equal(s.om.asked.length, n + 1);
    s.skip(HOUR * 2); const a = await s.ask(GREEN); assert.deepEqual([a.live, a.why, a.values], [false, 'down', undefined]);
  });

test('server, no number here: looks outward for the nearest square with waves, and remembers it', async t => {
  const s = await setup(t, { hasWaves: (lat, lon) => lon >= 121.65 }), a = await s.ask('kind=sea&lat=22.7&lon=121.5');
  assert.deepEqual([a.live, a.lat, a.lon], [true, 22.7, 121.7], 'due east, not the far corner'); const wind = s.om.asked.at(-1); assert.deepEqual(wind.places, [[22.7, 121.7]], 'the wind of the same square'); assert.equal(s.calls(), 1 + 8 + 8 + 1);
  s.skip(HOUR * 1.1); const n = s.calls(); assert.ok((await s.ask('kind=sea&lat=22.7&lon=121.5')).live); assert.equal(s.calls(), n + 2);
});
test('server, no sea anywhere near: says so, and is not looked at again for a week', async t => {
  const s = await setup(t, { hasWaves: () => false }), a = await s.ask('kind=sea&lat=23.5&lon=120.9'); assert.deepEqual([a.live, a.why], [false, 'none']); assert.equal(s.calls(), 25);
  s.skip(864e5); await s.ask('kind=sea&lat=23.5&lon=120.9'); assert.equal(s.calls(), 25);
  const other = await setup(t, { status: 400, body: '{"error":true,"reason":"No data is available for this location"}' }); assert.equal((await other.ask(GREEN)).why, 'none');
});
test('server: single numbers the model lacks are null, the mean period stands in for the peak', async t => {
  const s = await setup(t, { without: ['swell_wave_peak_period', 'wind_gusts_10m', 'snow_depth'] }), a = await s.ask(GREEN); assert.equal(a.values.swellPeriod, 9); assert.equal(a.values.gust, null); assert.equal((await s.ask(YUSHAN)).values.snowDepth, null);
  s.world.without = ['temperature_2m']; assert.equal((await s.ask('kind=land&lat=24.4&lon=121.2')).why, 'none');
});

test('server, over the limit: the share of the day is never passed, and it opens again the next day', async t => {
  const s = await setup(t, {}, { outsidePerDay: 7 }), got = await Promise.all(Array.from({ length: 12 }, (_, i) => s.ask(`kind=land&lat=${10 + i}&lon=120`)));
  assert.equal(s.calls(), 7); assert.equal(got.filter(a => a.live).length, 7); const full = await s.ask('kind=land&lat=40&lon=120'); assert.deepEqual([full.live, full.why], [false, 'full']); assert.ok(full.again <= 86400);
  assert.ok((await s.ask('kind=land&lat=10&lon=120')).live, 'what is known is still given'); s.skip(full.again * 1000 + 1000); assert.ok((await s.ask('kind=land&lat=40&lon=120')).live);
  // a search of eight squares costs eight
  const w = await setup(t, { hasWaves: () => false }, { outsidePerDay: 20 }); assert.equal((await w.ask(GREEN)).why, 'full'); assert.equal(w.calls(), 17);
});
test('server: guard in front of it', async t => {
  const s = await setup(t), door = async () => await guard(new Request('https://t.test/'), s.db, { game: 'g', what: 'weather', perMinute: 3 }) || { status: (await s.ask(GREEN)).status }, got = [];
  for (let i = 0; i < 5; i++) got.push((await door()).status); assert.deepEqual(got, [200, 200, 200, 429, 429]); assert.equal(s.calls(), 2);
});
test('server: nothing set up, a broken database, a wrong question: nothing is asked outside', async t => {
  const s = await setup(t); assert.equal((await s.ask(GREEN, { db: null })).why, 'off'); assert.equal((await s.ask(GREEN, { db: { prepare() { throw new Error('gone'); }, batch: async () => { throw new Error('gone'); } } })).why, 'down');
  for (const q of ['', 'kind=air&lat=1&lon=1', 'kind=sea', 'kind=sea&lat=&lon=1', 'kind=sea&lat=91&lon=1', 'kind=sea&lat=1&lon=181', 'kind=land&lat=x&lon=1', 'kind=land&lat=NaN&lon=1']) assert.equal((await s.ask(q)).status, 400, q);
  assert.equal((await s.ask('kind=sea&lat=51&lon=1', { allow: lat => lat < 27 })).status, 403); assert.equal(s.calls(), 0);
  assert.equal((await weather(new Request('https://t.test/', { method: 'POST' }), s.db, { game: 'g' })).status, 405); await assert.rejects(weather(new Request('https://t.test/'), s.db, {}), /game/);
});
test('server: over the date line, and a key that stays inside', async t => {
  const s = await setup(t, { hasWaves: (lat, lon) => lon < 0 }, { key: 'secret' }), a = await s.ask('kind=sea&lat=0&lon=179.9'); assert.deepEqual([a.lat, a.lon], [0, -180]); assert.ok(s.om.asked.every(x => x.q.apikey === 'secret')); assert.ok(!JSON.stringify(a).includes('secret')); assert.ok(!JSON.stringify(s.db.raw('SELECT * FROM pm_weather')).includes('secret'));
});
test('server: old squares are forgotten', async t => { const s = await setup(t); await s.ask(GREEN); s.skip(31 * 864e5); await s.ask(YUSHAN); assert.deepEqual(s.db.raw("SELECT key FROM pm_weather WHERE key LIKE 'g/sea%'"), []); });

const OWN = { windSpeed: 4, windFrom: 350, fetch: 50, swellHeight: .5, swellPeriod: 7, swellFrom: 90 };
/** The browser half on our own server */
function browser(t, s, opts = {}) {
  const was = globalThis.fetch, sent = []; t.after(() => { globalThis.fetch = was; });
  globalThis.fetch = async (u, o) => { if (!String(u).startsWith('/api')) return was(u, o); sent.push(u); return s.answer ? s.answer() : weather(new Request('https://t.test' + u), s.db, { game: 'g', seaUrl: s.om.seaUrl, landUrl: s.om.landUrl }); };
  return { sent, w: createWeather({ fallback: OWN, ...opts }) };
}
test('browser: glides to the real numbers, never jumps, turns the short way', async t => {
  const s = await setup(t), { w } = browser(t, s); assert.deepEqual(w.values, OWN); assert.equal(w.live, false); assert.equal(w.source, null);
  assert.equal(await w.look(22.66, 121.49), true); assert.deepEqual(w.values, OWN, 'not yet'); assert.deepEqual(w.source, WEATHER_SOURCE); assert.deepEqual(w.place, { lat: 22.7, lon: 121.5 }); assert.deepEqual(w.missing, []);
  const same = w.values; let last = { ...w.values };
  for (let i = 0; i < 60 * 300; i++) { const v = w.step(i % 500 ? 1 / 60 : 30); assert.equal(v, same); assert.ok(Math.abs(v.windSpeed - last.windSpeed) < .06 && Math.abs(v.swellHeight - last.swellHeight) < .02, 'a small step, after a long gap too'); assert.ok(v.windFrom >= 350 || v.windFrom <= 35.001, 'over north, not round by south: ' + v.windFrom); last = { ...v }; }
  assert.deepEqual(w.values, { windSpeed: 8.5, windFrom: 35, fetch: fetchFor(8.5, .7), swellHeight: 1.6, swellPeriod: 10.5, swellFrom: 95 });
});
test('browser: the names and the meaning of the numbers are those of the sea', async t => { const s = await setup(t), { w } = browser(t, s); await w.look(22.66, 121.49); w.jump(); for (const k of ['windSpeed', 'windFrom', 'fetch', 'swellHeight', 'swellPeriod', 'swellFrom']) assert.ok(Number.isFinite(w.values[k]), k); });
test('browser: asks once for one square however often it is called, again after an hour or in a new square', async t => {
  const s = await setup(t), { w, sent } = browser(t, s); for (let i = 0; i < 100; i++) w.look(22.66 + i * 1e-5, 121.49); await w.look(22.66, 121.49); assert.deepEqual(sent, ['/api/weather?kind=sea&lat=22.7&lon=121.5']);
  const moving = w.look(22.9, 121.49), on = w.look(23.1, 121.49); await Promise.all([moving, on]); assert.equal(sent.at(-1), '/api/weather?kind=sea&lat=23.1&lon=121.5', 'the place we went to while it was asking'); assert.equal(w.place.lat, 23.1);
  const n = sent.length; s.skip(HOUR + 1000); await w.look(23.1, 121.49); assert.equal(sent.length, n + 1);
});
test('browser: no answer, no server, too old: the game\'s own numbers, said so, and no hammering', async t => {
  for (const [answer, why] of [[() => { throw new TypeError('offline'); }, 'down'], [() => new Response('no', { status: 404 }), 'down'], [() => new Response('<html>'), 'down'], [() => Response.json({ live: false, why: 'none', again: 9999 }), 'none'], [() => Response.json({ live: true, values: { windSpeed: '9', other: 1 } }), 'none']]) {
    const s = { answer }, said = [], { w, sent } = browser(t, s, { on: x => said.push(x) }); for (let i = 0; i < 50; i++) await w.look(22.66, 121.49); assert.equal(sent.length, 1, why); w.step(10); assert.deepEqual([w.live, w.why, w.source, w.at], [false, why, null, null]); assert.deepEqual(w.values, OWN); assert.deepEqual(said, []);
  }
  const s = await setup(t), said = [], { w } = browser(t, s, { on: x => said.push(x) }); await w.look(22.66, 121.49); w.jump(); s.skip(WEATHER_DEFAULTS.oldMs + 1000); w.step(.016); assert.deepEqual([w.live, w.why], [false, 'old']); assert.ok(w.values.windSpeed > 8.4, 'back to our own slowly too'); assert.equal(w.target.windSpeed, 4); assert.deepEqual(said, [true, false]);
});
test('browser: along the edge of a square, and from place to place while the server is down, it does not ask again and again', async t => {
  const s = await setup(t), { w, sent } = browser(t, s); for (let i = 0; i < 40; i++) await w.look(i % 2 ? 22.749 : 22.751, 121.49); assert.equal(sent.length, 1); await w.look(22.9, 121.49); assert.equal(sent.length, 2);
  s.answer = () => new Response('', { status: 503 }); for (let i = 0; i < 20; i++) await w.look(30 + i, 121.49); assert.equal(sent.length, 3); assert.equal(w.live, false);
  s.skip(301000); s.answer = null; assert.ok(await w.look(49, 121.49));
  // a place with no numbers says nothing about the next one
  s.answer = () => Response.json({ live: false, why: 'none', again: 9999 }); await w.look(10, 120); s.answer = null; assert.ok(await w.look(11, 120));
});
test('browser: what we had here outlives a failure, but not a move', async t => {
  const s = await setup(t), { w } = browser(t, s); await w.look(22.66, 121.49); s.answer = () => new Response('', { status: 500 }); s.skip(HOUR + 1000); assert.equal(await w.look(22.66, 121.49), true); assert.equal(await w.look(25, 122), false); assert.equal(w.target.windSpeed, 4);
});
test('browser: through createOnline a full server is not asked again', async t => {
  const s = { answer: () => new Response('{"error":"full","until":' + (Date.now() + 5 * HOUR) + '}', { status: 429, headers: { 'retry-after': '18000' } }) }; let ahead = 0; Date.now = () => real() + ahead; t.after(() => { Date.now = real; });
  const online = createOnline({ slot: '' }), { w, sent } = browser(t, s, { online }); await w.look(22.66, 121.49); ahead += HOUR * 3; await w.look(22.66, 121.49); await w.look(30, 122); assert.equal(sent.length, 1); assert.equal(w.live, false);
});
test('browser: a name the model lacks is the game\'s own; a temperature without its height is worth nothing', async t => {
  const s = await setup(t, { without: ['swell_wave_peak_period', 'swell_wave_period', 'wind_wave_height'] }), { w } = browser(t, s); await w.look(22.66, 121.49); assert.equal(w.live, true); assert.deepEqual(w.missing, ['fetch', 'swellPeriod']); assert.equal(w.target.swellPeriod, 7); assert.equal(w.target.fetch, 50);
  const own = { temperature: 12, elevation: 1500, snowDepth: 0 }, land = browser(t, { answer: () => Response.json({ live: true, values: { temperature: -3, elevation: null, snowDepth: .4 } }) }, { kind: 'land', fallback: own }).w; await land.look(23.47, 120.9573); assert.deepEqual(land.target, { temperature: 12, elevation: 1500, snowDepth: .4 });
});
test('browser: both halves cut the map into the same squares; a forgotten number is said at once', () => {
  assert.deepEqual(WEATHER_DEFAULTS.cell, WEATHER_LIMITS.cell); assert.throws(() => createWeather({}), /fallback/); assert.throws(() => createWeather({ fallback: { windSpeed: undefined } }), /fallback/); assert.throws(() => createWeather({ kind: 'moon', fallback: OWN }), /kind/);
});
test('the height of the air and how far the wind has blown', () => {
  assert.equal(temperatureAt({ temperature: 0, elevation: 3000 }, 3952), -.0065 * 952); assert.equal(temperatureAt({ temperature: 5, elevation: 1000 }, 1000), 5);
  // JONSWAP the other way round: 10 m/s over 100 km raises .0016 * 10 * sqrt(100000 / 9.81) = 1.615 m
  assert.ok(Math.abs(fetchFor(10, .016 * Math.sqrt(1e5 / 9.81)) - 100) < 1e-9); assert.equal(fetchFor(0, 1), null); assert.equal(fetchFor(5, 0), null); assert.equal(fetchFor(5, null), null); assert.equal(fetchFor(2, 5), 1000); assert.equal(fetchFor(20, .01), 1);
});
test('no key and no place is written into either half', () => { for (const f of ['server/weather.js', 'src/net/weather.js']) { const code = readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\/\*[^]*?\*\//g, ''); assert.ok(!/apikey['"]?\s*[:=]\s*['"]/.test(code) && !/12[01]\.\d|2[2-5]\.\d/.test(code), f); } });
