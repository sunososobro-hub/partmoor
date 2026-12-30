import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadio, roundOrder, radioGain, readRadioChoice, nextRadioStop } from '../src/av/radio.js';
import { createRandom } from '../src/data/random.js';

const songs = [{ name: 'a', seconds: 10 }, { name: 'b', seconds: 20 }, { name: 'c', seconds: 30 }, { name: 'd', seconds: 40 }];
const station = seed => createRadio(songs, seed, { random: createRandom });

test('the same seed and time give the same song, part way through', () => {
  for (const t of [0, 5, 99.5, 12345.6]) assert.deepEqual(station(7).at(t), station(7).at(t));
  const one = station(7), first = one.at(0), later = one.at(3);
  assert.equal(later.song, first.song);
  assert.equal(later.offset, 3);
});

test('a round plays each song once and does not begin with the one just heard', () => {
  for (let round = -1; round < 200; round++) {
    const order = roundOrder(4, round, 'x', createRandom);
    assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
    assert.notEqual(order[0], roundOrder(4, round - 1, 'x', createRandom)[3], `round ${round}`);
  }
});

test('skip begins the next song now', () => {
  const radio = station(3), before = radio.at(4);
  radio.skip(4);
  const after = radio.at(4);
  assert.notEqual(after.song, before.song);
  assert.ok(after.offset < 0.01);
});

test('one song, no song, no random', () => {
  assert.equal(createRadio([songs[0]], 1, { random: createRandom }).at(25).offset, 5);
  const none = createRadio([], 1, { random: createRandom });
  assert.equal(none.at(5), null);
  none.skip(5);
  assert.throws(() => createRadio(songs, 1), /random/);
});

test('what was kept is made whole', () => {
  const standard = { isOn: false, knob: 0.5 };
  for (const bad of [null, '', 'no', '5', 'null', '{"knob":2,"isOn":1}']) assert.deepEqual(readRadioChoice(bad, standard), standard, `${bad}`);
  assert.deepEqual(readRadioChoice('{"isOn":true,"knob":0}', standard), { isOn: true, knob: 0 });
  assert.deepEqual(readRadioChoice(null), { isOn: true, knob: 0.75 });
});

test('volume curve and the one button', () => {
  assert.equal(radioGain(0.5), 0.25);
  assert.equal(nextRadioStop(0.45), 0.75);
  assert.equal(nextRadioStop(1), 0.45);
  assert.equal(nextRadioStop(0.2, [0.3, 0.6]), 0.3);
});
