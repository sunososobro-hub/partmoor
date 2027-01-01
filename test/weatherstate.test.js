// One weather for all: the same for everybody, at every frame rate, and nothing in it jumps.
import test from 'node:test'; import assert from 'node:assert/strict';
import { WEATHERS, createWeatherState, stepSnowCover, stepWetness, windVector } from '../src/world/sky/weatherstate.js';
const numbers = s => [s.clouds, s.rain, s.snow, s.mist, s.thunder, ...s.wind, s.windSpeed, s.windFrom, s.wetness, s.wet.cloth, s.wet.leaves, s.snowCover];
const close = (a, b, by, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${what}: ${i}: ${v} / ${b[i]}`));
const run = (w, seconds, hz, at, seen) => { for (let i = 0; i < Math.round(seconds * hz); i++) { w.update(1 / hz, at); seen?.(w.state); } return w; };

test('the same seed gives the same weather, another seed other gusts and lightning', () => {
  const play = seed => { const told = [], w = createWeatherState({ seed, onLightning: e => told.push(e) }); w.set('storm'); run(w, 120, 60); return [numbers(w.state), told]; };
  assert.deepEqual(play(5), play(5)); const [a, b] = [play(5), play(6)]; assert.notDeepEqual(a[1], b[1]); assert.notDeepEqual(a[0].slice(5, 7), b[0].slice(5, 7)); assert.ok(a[1].length > 2);
});
test('60 and 120 pictures a second, and uneven ones, come to the same', () => {
  const plan = [[0, 'storm'], [60, 'clear'], [90, 'snow']];
  const play = (frames, planned = true) => { const told = [], w = createWeatherState({ seed: 3, onLightning: e => told.push(e) }); let t = 0, n = 0; if (planned) for (const [at, kind] of plan) w.set(kind, { at });
    for (const dt of frames(150)) { while (!planned && n < 3 && t >= plan[n][0]) w.set(plan[n++][1]); w.update(dt); t += dt; } return [numbers(w.state), told.map(e => e.id)]; };
  const even = hz => s => Array(s * hz).fill(1 / hz), uneven = s => { const out = []; let t = 0, i = 0; while (t < s) { const d = Math.min([.004, .05, .016, .11, .3][i++ % 5], s - t); out.push(d); t += d; } return out; };
  const [a, told] = play(even(60)), [b, told2] = play(even(120)), [c, told3] = play(uneven); close(a, b, 1e-6, '120'); close(a, c, 1e-6, 'uneven'); assert.deepEqual(told2, told); assert.deepEqual(told3, told); assert.ok(told.length > 2);
  close(play(even(60), false)[0], play(even(120), false)[0], .05, 'told in the middle of a step, not planned: at most one step apart');
});
test('after the rain the ground dries slowly, without a jump', () => {
  const w = createWeatherState(); assert.equal(w.state.wetness, 0); w.set('rain'); run(w, 30, 30); const soon = w.state.wetness; assert.ok(soon > .05 && soon < .7, 'gets wet little by little: ' + soon);
  run(w, 300, 30); assert.ok(w.state.wetness > .98); assert.equal(w.state.rain, WEATHERS.rain.rain); w.set('clear'); let was = w.state.wetness, most = 0;
  run(w, 120, 30, undefined, s => { assert.ok(s.wetness <= was); most = Math.max(most, was - s.wetness); was = s.wetness; }); assert.ok(most < .001, 'a step: ' + most); assert.equal(w.state.rain, 0, 'the last drops do not hang on'); assert.ok(was > .5 && was < .95, 'two minutes later still wet: ' + was);
  assert.ok(w.state.wet.leaves < w.state.wet.cloth && w.state.wet.cloth < was, 'leaves dry first, the ground last'); w.update(3600); assert.equal(w.state.wetness, 0);
});
test('no number jumps when the weather turns', () => {
  const w = createWeatherState({ gustFactor: 1 }); for (const kind of ['storm', 'fog', 'snow', 'clear']) { w.set(kind); let was = numbers(w.state); run(w, 40, 60, undefined, s => { const now = numbers(s); now.forEach((v, i) => { const d = i === 8 ? 0 : Math.abs(v - was[i]); assert.ok(d < .03, `${kind} ${i}: ${d}`); }); was = now; }); }
});
test('wind: told by where it comes from, and it blows the other way', () => {
  // x is east, -z north, as in sunDirection()
  for (const [from, x, z] of [[0, 0, 10], [90, -10, 0], [180, 0, -10], [270, 10, 0], [360, 0, 10]]) { const [wx, wz] = windVector(10, from); assert.ok(Math.abs(wx - x) < 1e-9 && Math.abs(wz - z) < 1e-9, `from ${from}: ${wx} ${wz}`);
    const w = createWeatherState({ windFrom: from, weather: { windSpeed: 10 }, gustFactor: 1 }); w.update(1); close(w.state.wind, [x, z], 1e-9, 'state from ' + from); assert.equal(w.state.windFrom, from % 360); }
  const [x, z] = windVector(10, 0, 90); assert.ok(Math.abs(x + 10) < 1e-9 && Math.abs(z) < 1e-9, 'a map with its north on +X: the north wind blows to -X');
  const t = createWeatherState({ windFrom: 350 }); t.set({ windFrom: 20 }); run(t, 200, 30, undefined, s => assert.ok(s.windFrom >= 349.9 || s.windFrom <= 20.1, 'the short way round: ' + s.windFrom)); assert.equal(t.state.windFrom, 20);
  const near = createWeatherState({ windFrom: 270, weather: { windSpeed: 10 }, gustFactor: 1, nearGround: .5 }); assert.ok(Math.abs(near.state.wind[0] - 5) < 1e-9); assert.equal(near.state.windSpeed, 10);
});
test('gusts go up to the one given and keep the middle', () => {
  const w = createWeatherState({ windFrom: 270, weather: { windSpeed: 8, gust: 14 } }), seen = []; run(w, 900, 10, undefined, s => seen.push(s.wind[0]));
  assert.ok(Math.max(...seen) <= 14 && Math.max(...seen) > 11.5 && Math.min(...seen) >= 2); assert.ok(Math.abs(seen.reduce((a, b) => a + b) / seen.length - 8) < .5); assert.equal(w.state.windSpeed, 8);
});
test('lightning: each stroke told once, the same one for players near each other, none in the clear', () => {
  const told = [[], []], at = [{ x: 0, z: 0 }, { x: 400, z: -300 }], all = at.map((_, i) => createWeatherState({ seed: 9, weather: 'storm', onLightning: e => told[i].push(e) }));
  for (let i = 0; i < 60 * 600; i++) all.forEach((w, k) => w.update(1 / 60, at[k]));
  const ids = told.map(l => l.map(e => e.id)); for (const l of ids) assert.equal(new Set(l).size, l.length); assert.ok(ids[0].length > 30 && ids[0].length < 75, 'about one in 12 s: ' + ids[0].length);
  const both = told[0].filter(e => ids[1].includes(e.id)); assert.ok(both.length > ids[0].length * .7); for (const e of both) assert.deepEqual(e, told[1].find(f => f.id === e.id));
  for (const e of told[0]) assert.ok(Math.hypot(e.x, e.z) <= 3000 && e.strength >= .5 && e.strength <= 1); for (let i = 1; i < told[0].length; i++) assert.ok(told[0][i].time >= told[0][i - 1].time);
  assert.equal(all[0].state.lightning.id, ids[0].at(-1)); const kept = all[0].state.lightning, n = told[0].length; all[0].set('clear'); run(all[0], 120, 30); const later = told[0].length; run(all[0], 600, 10); assert.equal(told[0].length, later); assert.ok(later - n < 8);
  all[0].update(0); all[0].updateTo(kept.time); assert.equal(told[0].length, later, 'going back in time tells nothing again');
  const away = createWeatherState({ seed: 9, weather: 'storm', onLightning: () => heard++ }); let heard = 0; away.update(7200); assert.ok(heard <= 3, 'no pile of thunder after an hour away: ' + heard);
});
test('saved and loaded it goes on exactly there; rubbish is turned away', () => {
  const a = createWeatherState({ seed: 11 }), b = createWeatherState({ seed: 2, weather: 'snow' }); a.set('storm'); a.set('fog', { at: 50 }); run(a, 33.3, 60); const kept = JSON.parse(JSON.stringify(a.save()));
  assert.equal(b.load(kept), true); assert.equal(b.name, 'storm'); assert.deepEqual(numbers(b.state), numbers(a.state)); const told = []; for (const w of [a, b]) { w.set({ thunder: 1 }); run(w, 40, 60); told.push(w.state.lightning); } assert.deepEqual(b.state, a.state); assert.deepEqual(told[0], told[1]); assert.equal(b.name, 'fog');
  const was = numbers(b.state); for (const bad of [null, 5, {}, { ...kept, v: 2 }, { ...kept, tick: 3 }, { ...kept, was: {} }, { ...kept, next: { ...kept.next, rain: null } }, { ...kept, plan: [null] }]) assert.equal(b.load(bad), false); assert.deepEqual(numbers(b.state), was);
});
test('a change planned for a shared time comes at that time for everybody', () => {
  const early = createWeatherState({ seed: 4 }), late = createWeatherState({ seed: 4 }); early.set('rain', { at: 30 }); run(early, 29, 60); assert.equal(early.state.rain, 0); run(late, 29.9, 24); late.set('rain', { at: 30 }); early.updateTo(75); late.updateTo(75); close(numbers(early.state), numbers(late.state), 1e-9, 'planned');
  const big = createWeatherState({ seed: 4, weather: 'rain' }); big.updateTo(1.8e9); assert.ok(numbers(big.state).every(Number.isFinite)); assert.equal(big.state.time, 1.8e9);
});
test('snow: piles up, melts, sooner in the rain, not in the frost; something else may know better', () => {
  const w = createWeatherState(); w.set('snow'); run(w, 600, 10); assert.ok(w.state.snowCover > .95); w.set('clear'); run(w, 200, 10); const left = w.state.snowCover; assert.ok(left > .4 && left < .95, 'melts slowly: ' + left);
  assert.ok(stepSnowCover(1, 100, { rain: 1 }) < stepSnowCover(1, 100)); assert.equal(stepSnowCover(1, 1e4, { temperature: -5 }), 1); assert.ok(stepSnowCover(1, 100, { temperature: 10 }) < stepSnowCover(1, 100, { temperature: 1 }));
  w.update(.1, { snowCover: .2 }); assert.equal(w.state.snowCover, .2); w.set('snow'); for (let i = 0; i < 600; i++) w.update(.1, { snowCover: .2 }); assert.equal(w.state.snowCover, .2, 'held'); w.update(.1); assert.ok(Math.abs(w.state.snowCover - .2) < .01, 'goes on from there');
});
test('one piece by itself: only wet ground', () => {
  let wet = 0; for (let i = 0; i < 400; i++) wet = stepWetness(wet, .1, { rain: 1 }); assert.ok(Math.abs(wet - stepWetness(0, 40, { rain: 1 })) < 1e-9, 'small steps or one big one'); assert.ok(Math.abs(wet - (1 - Math.exp(-1))) < 1e-9);
  assert.ok(stepWetness(1, 100, { clouds: 1 }) > stepWetness(1, 100), 'dries slower under clouds'); assert.ok(Math.abs(stepWetness(0, 1e5, { rain: .1 }) - .25) < 1e-9, 'a drizzle only damps'); assert.equal(stepWetness(.001, 1), 0);
});
test('real weather goes in as it is; names and limits', () => {
  const w = createWeatherState({ weather: 'fair' }); w.set({ windSpeed: 9, gust: 13, windFrom: 400, temperature: -3, elevation: 3952, snowDepth: .05, snowfall: 1.5, swellHeight: 2, fetch: 100, rain: null, clouds: NaN }, { now: true });
  assert.deepEqual([w.state.windSpeed, w.state.windFrom, w.state.snow, w.state.clouds, w.state.rain, w.name], [9, 40, .5, .4, 0, 'custom']); w.update(1); assert.ok(Math.abs(w.state.snowCover - .5) < 1e-9);
  w.set({ rain: 7, clouds: -1, windSpeed: 1e9 }, { now: true }); assert.deepEqual([w.state.rain, w.state.clouds, w.state.windSpeed], [1, 0, 100]);
  assert.throws(() => w.set('hail'), /no weather called hail/); assert.throws(() => createWeatherState({ weather: 'x' })); const own = createWeatherState({ weathers: { dust: { clouds: .5, mist: 6 } }, weather: 'dust' }); assert.deepEqual([own.state.mist, own.state.clouds, own.name], [6, .5, 'dust']);
  const s = w.state, wind = s.wind; w.update(.5); assert.ok(w.state === s && s.wind === wind, 'always the same object and the same pair: hand them over once'); for (const dt of [NaN, -1, undefined, 0]) w.update(dt, {}); assert.ok(numbers(s).every(Number.isFinite));
  const wetStart = createWeatherState({ weather: 'rain' }); assert.equal(wetStart.state.wetness, 1, 'it has rained before the game began');
});
