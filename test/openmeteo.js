// A stand-in for Open-Meteo, a real http server. The shape of its answers is taken from the written documentation (2027-01-01), not from a recorded
// answer: open-meteo.com could not be reached where this was written. The numbers are made up.
import { createServer } from 'node:http';

/** @param world {hasWaves(lat, lon), status, body, slow (ms), hours} - may be changed while it runs  @returns {{seaUrl, landUrl, asked, close}} asked: [{path, q, places}] */
export async function fakeOpenMeteo(world = {}) {
  const asked = [], NUMBERS = { wave_height: 1.9, swell_wave_height: 1.6, swell_wave_peak_period: 10.5, swell_wave_period: 9, swell_wave_direction: 95, wind_wave_height: .7, wind_wave_period: 3.8, wind_wave_direction: 40, wind_speed_10m: 8.5, wind_direction_10m: 35, wind_gusts_10m: 12, temperature_2m: -3.5, snow_depth: .25, snowfall: .7, freezing_level_height: 3300 };
  const server = createServer((request, response) => {
    const u = new URL(request.url, 'http://x'), q = Object.fromEntries(u.searchParams), lats = q.latitude.split(',').map(Number), lons = q.longitude.split(',').map(Number), sea = u.pathname === '/v1/marine';
    asked.push({ path: u.pathname, q, places: lats.map((y, i) => [y, lons[i]]) });
    const time = [Math.floor(Date.now() / 3600000) * 3600].flatMap(t => Array.from({ length: world.hours ?? 1 }, (_, i) => t + i * 3600));
    const one = (lat, lon) => ({ latitude: lat + .01, longitude: lon - .01, elevation: sea ? 0 : 3100, generationtime_ms: .1, utc_offset_seconds: 0, timezone: 'GMT', hourly_units: {}, hourly: { time, ...Object.fromEntries(q.hourly.split(',').map(k => [k, time.map((_, i) => sea && world.hasWaves && !world.hasWaves(lat, lon) || world.without?.includes(k) ? null : (world.numbers?.[k] ?? NUMBERS[k]) + i * 100)])) } });
    const all = lats.map((y, i) => one(y, lons[i]));
    setTimeout(() => { response.writeHead(world.status ?? 200, { 'content-type': 'application/json' }); response.end(world.body ?? JSON.stringify(all.length === 1 ? all[0] : all)); }, world.slow ?? 0);
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const at = `http://127.0.0.1:${server.address().port}`;
  return { seaUrl: at + '/v1/marine', landUrl: at + '/v1/forecast', asked, world, close: () => { server.closeAllConnections(); server.close(); } };
}
