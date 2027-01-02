/* Waves that come ashore: they steepen, break, run up the beach and back, and leave foam and wet sand. Worked out on the graphics card for a square round the player
 * (WebGPU compute shaders), out of the sea of `seawaves`; colour and mirrored sky stay with `water`. three.js comes from the game.
 * This file only passes the public names on; the code is in surf/. */
export { SURF } from './surf/numbers.js';
export { createSurf, surfSheet, surfSheetAt } from './surf/surf.js';
