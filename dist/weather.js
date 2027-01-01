/* partmoor 0.57.0 weather | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The weather of a real place for a game: the wind and the waves of a piece of sea, or the air and the snow on a piece of land. Browser side; the game's own
 * server asks outside and keeps the answer (server/weather.js). Nothing is drawn here. What is shown glides to new numbers and never jumps, and where there is
 * nothing real (no server, no answer, too old, no such number) it is the game's own number and `live` is false. Nothing asks by itself: no timers, no retries.
 * Directions are where it COMES FROM, 0 north, 90 east, clockwise, as in the weather report. */
const { clamp } = (() => {
// Small sums that several parts need. Not a part: no state, no three.js, no DOM, no imports. build.mjs copies what a part asks
// for into its dist/ file, where nothing else can see it. Two sums belong together here only if they give the very same bits.
// Not named like TSL nodes (smoothstep…): a part's `const { smoothstep } = TSL` would hide ours without a word.

/** x held between a and b; a NaN stays a NaN. */
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
/** x held between 0 and 1; a NaN stays a NaN. */
const clamp01 = x => Math.max(0, Math.min(1, x));
/** The smooth S between 0 and 1, for a t already known to lie there: nothing is held. */
const smoothCurve = t => t * t * (3 - 2 * t);
/** smoothCurve of x, held between 0 and 1 first. */
const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** 0 at a, 1 at b, smooth between and held outside; b below a runs the other way. */
const smoothBetween = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
return { clamp };
})();

const WEATHER_DEFAULTS = {
  url: '/api/weather',
  kind: 'sea',            // or 'land'
  easeSeconds: 20,        // two thirds of the way to new numbers take so long
  everyMs: 3600000,       // the same place is asked for again after this at the earliest
  oldMs: 10800000,        // numbers we have had for longer than this are no longer real: back to the game's own
  timeoutMs: 12000,       // longer than the server's own
  cell: { sea: .1, land: .05 },   // degrees, as in server/weather.js: places in one square are one question
};
const TURNS = ['windFrom', 'swellFrom', 'windWaveFrom'], LAPSE = .0065, G = 9.81;

/** The air at another height (m) than the one it was given for: 6.5 °C colder for every 1,000 m up. @param land {temperature, elevation} */
const temperatureAt = (land, height) => land.temperature - LAPSE * (height - land.elevation);

/** Over how many km the wind must have blown to raise waves of this height (JONSWAP growth, held between 1 and 1,000 km); null where that cannot be told.
 *  The weather report has no such number; the sea needs one. */
const fetchFor = (windSpeed, windWaveHeight) => windSpeed >= 1 && windWaveHeight > 0 ? clamp(G * (windWaveHeight / (.0016 * windSpeed)) ** 2 / 1000, 1, 1000) : null;

/**
 * @param {object} opts  WEATHER_DEFAULTS plus
 *   fallback  required: the game's own number for everything it uses; only these names come back. Sea: windSpeed (m/s at 10 m), gust, windFrom, fetch (km, worked
 *             out with fetchFor), waveHeight, swellHeight (m), swellPeriod (s), swellFrom, windWaveHeight, windWavePeriod, windWaveFrom.
 *             Land: temperature (°C), elevation (m, the height the temperature is for), snowDepth (m), snowfall (cm in an hour), freezingHeight (m)
 *   online    a createOnline(), so that a server in trouble is left alone
 *   on(live)  called when `live` changes
 * @returns {{look(lat, lon), step(dt), jump(), use(numbers), values, target, live, missing, at, place, source, why}}
 *   look     where we are. May be called every frame: it asks only for a new square or when the numbers are old, one question at a time. Resolves to `live`
 *   step     every frame, seconds. Glides, gives back `values`: always the same object, every number in it is finite
 *   jump     take the new numbers at once: behind a loading screen
 *   live     false = the game's own numbers; say so if the weather is shown. missing = names that are the game's own although the rest is real
 *   source   {text, url, licence} to be shown as a link wherever the numbers are used, null while nothing is real
 *   at       the hour the numbers are for (ms), place = {lat, lon} of the square they came from: near a coast a little way out at sea
 */
function createWeather(opts) {
  const o = { ...WEATHER_DEFAULTS, ...opts, cell: { ...WEATHER_DEFAULTS.cell, ...opts?.cell } }, own = { ...o.fallback }, names = Object.keys(own), size = o.cell[o.kind];
  if (!size) throw new Error('weather: kind is sea or land'); if (!names.length || !names.every(k => Number.isFinite(own[k]))) throw new Error('weather: fallback needs a number for every name');
  const values = { ...own }, target = { ...own }; let live = false, why = '', missing = [], news = null, here = '', moved = false, asking = null, next = 0, rest = 0, since = 0, at = null;
  const say = (now, because) => { why = now ? '' : because; if (now !== live) { live = now; o.on?.(live); } };
  function drop(because) { Object.assign(target, own); missing = []; news = null; say(false, because); }
  function take(n) {
    const real = { ...n.values }; if (own.fetch !== undefined) real.fetch = fetchFor(real.windSpeed, real.windWaveHeight);
    missing = names.filter(k => !Number.isFinite(real[k])); if (missing.length === names.length) return drop('none');
    for (const k of names) target[k] = Number.isFinite(real[k]) ? real[k] : own[k];
    const air = ['temperature', 'elevation'];   // one is worth nothing without the other
    if (air.every(k => k in own) && air.some(k => missing.includes(k))) for (const k of air) { target[k] = own[k]; if (!missing.includes(k)) missing.push(k); }
    news = n; moved = false; since = Date.now(); say(true);
  }
  async function ask(lat, lon, key) {
    next = Date.now() + o.everyMs;
    const send = () => fetch(`${o.url}${o.url.includes('?') ? '&' : '?'}kind=${o.kind}&lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(o.timeoutMs) });
    let n = null; try { const r = o.online ? await o.online.ask(send) : await send(); if (r?.ok) n = await r.json(); } catch { /* no answer */ }
    if (key !== here) return;   // we have moved on meanwhile
    if (n?.live === true && n.values && typeof n.values === 'object') return take(n);
    // no answer, or one that says there is none: not before the time it gives, and never within a minute
    next = Date.now() + clamp(Number(n?.again) * 1000 || 300000, n?.why === 'busy' ? 5000 : 60000, 86400000); if (o.online) next = Math.max(next, o.online.until);
    if (!['none', 'busy'].includes(n?.why)) rest = next;   // the trouble is the server's: another place would not fare better
    if (!news || moved) drop(n?.why || 'down');   // what we had here is still good until it is too old
  }
  return {
    values, target, get live() { return live; }, get missing() { return [...missing]; }, get why() { return why; }, get at() { return news?.at ?? null; }, get source() { return news?.source ?? null; },
    get place() { return news ? { lat: news.lat, lon: news.lon } : null; },
    async look(lat, lon) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return live;
      // a little way over the edge still counts as the same square, or walking along the edge would ask all the time
      if (!at || Math.abs(lat - at[0]) > size * .7 || Math.abs(lon - at[1]) > size * .7) at = [lat, lon].map(x => Math.round(Math.round(x / size) * size * 1e4) / 1e4);
      const [y, x] = at, key = `${y},${x}`;
      if (key !== here) { here = key; next = rest; moved = true; }   // the old numbers stay on the screen until there are new ones
      while (asking) await asking;
      if (key !== here) return live;
      if (Date.now() < next) { if (moved && news) drop('down'); return live; }   // the numbers of the last place are not those of this one
      asking = ask(y, x, key); try { await asking; } finally { asking = null; }
      return live;
    },
    step(dt) {
      if (live && Date.now() - since > o.oldMs) drop('old');
      const s = clamp(dt || 0, 0, .25), share = o.easeSeconds > 0 ? 1 - Math.exp(-s / o.easeSeconds) : 1;   // a long gap (the page was hidden) is no reason to jump
      for (const k of names) {
        const turn = TURNS.includes(k), d = turn ? ((target[k] - values[k]) % 360 + 540) % 360 - 180 : target[k] - values[k];   // the short way round
        if (Math.abs(d) < Math.max(1e-3, Math.abs(target[k]) * 1e-4)) values[k] = target[k]; else { const v = values[k] + d * share; values[k] = turn ? (v % 360 + 360) % 360 : v; }
      }
      return values;
    },
    jump() { Object.assign(values, target); return values; },
  };
}

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { WEATHER_DEFAULTS, temperatureAt, fetchFor, createWeather });
P.parts.weather = '0.57.0';
})();
