/* partmoor 0.57.0 radio | MIT | https://github.com/sunososobro-hub/partmoor | built from src/, do not edit */
(() => {
'use strict';
/* The clock of a radio station: it plays on whether anyone listens or not, so whoever turns it on hears the middle of a song.
 * Numbers only: no sound is loaded or played. Stream the song with an <audio> of your own and seek to `offset`.
 *
 * createRadio(songs, seed, {random})
 *   songs   [{seconds, ...anything of the game's}]
 *   random  `createRandom` of the `random` part (parts do not import each other): the same seed gives the same programme
 *   at(now)   -> {song, offset} on any clock in seconds that only goes forward; null with no song of any length
 *   skip(now)    ends the song that is on: the next begins now. For a file that cannot be had, or that ended early
 * Each round plays every song once, and with three or more never starts with the last one of the round before. */

/** The places of the songs of one round, in the order they come */
function roundOrder(count, round, seed, random) {
  const shuffled = which => random(`${seed}/${which}`).shuffle(Array.from({ length: count }, (_, i) => i));
  const order = shuffled(round);
  // only the first two can change places, so the last of a round is known without the rounds before it
  if (count > 2 && order[0] === shuffled(round - 1)[count - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

function createRadio(songs, seed, { random } = {}) {
  if (typeof random !== 'function') throw new Error('createRadio: give {random: createRandom}');
  const total = songs.reduce((sum, song) => sum + song.seconds, 0);
  let ahead = 0; // seconds the station is ahead of the clock, from skipped songs

  const at = now => {
    if (!(total > 0)) return null;
    const time = now + ahead, round = Math.floor(time / total), order = roundOrder(songs.length, round, seed, random);
    let offset = time - round * total;
    for (const index of order) {
      if (offset < songs[index].seconds) return { song: songs[index], offset };
      offset -= songs[index].seconds;
    }
    // what rounding leaves over at the very end
    const song = songs[order[order.length - 1]];
    return { song, offset: song.seconds };
  };

  return {
    at,
    skip(now) {
      const on = at(now);
      // a hair more, so that rounding does not leave the end of the old song
      if (on) ahead += on.song.seconds - on.offset + 1e-3;
    },
  };
}

/** What a song's volume is multiplied with: the knob (0 to 1) squared, so every step of it sounds like the same step */
const radioGain = knob => knob * knob;

/** What the player chose, from the text a game kept. Anything unreadable or out of range gives `standard` ({isOn, knob}, the game's own) */
function readRadioChoice(kept, standard = { isOn: true, knob: 0.75 }) {
  let was;
  try { was = JSON.parse(kept); } catch { /* as if nothing was kept */ }
  const { isOn, knob } = was ?? {};
  return {
    isOn: typeof isOn === 'boolean' ? isOn : standard.isOn,
    knob: typeof knob === 'number' && knob >= 0 && knob <= 1 ? knob : standard.knob,
  };
}

/** For a single volume button: the next stop louder, and from the top back to the quietest. Stops go from quiet to loud */
const nextRadioStop = (knob, stops = [0.45, 0.75, 1]) => stops.find(stop => stop > knob + 0.01) ?? stops[0];

const P = globalThis.Partmoor ??= { parts: {} };
Object.assign(P, { roundOrder, createRadio, radioGain, readRadioChoice, nextRadioStop });
P.parts.radio = '0.57.0';
})();
