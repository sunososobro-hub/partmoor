/* Ground that keeps what pressed on it: feet, tyres, skis, something dragged. Snow, sand, mud. A square round the player remembers, for every spot,
 * how deep it is pressed, how much was pushed up beside it and how hard it is packed, and slowly heals. In TSL, for WebGPURenderer (three.js r180
 * or newer), on WebGPU and on its WebGL 2 fallback; not for the old WebGLRenderer. THREE and TSL are handed in, not imported.
 * How to draw only: when a foot lands, how deep, and what colour packed snow has are the game's business. It gives numbers, not a material.
 *
 * imprint/plan.js   which stamps, which square, what heals now: sums only, no three.js
 * imprint/draw.js   the pictures and what a material reads from them
 *
 * The idea (one picture that wraps round, one pass that heals and stamps, the ring of pushed-up snow, the filter for coarse land) is rewritten in TSL
 * from the WGSL of snowflow_demo (https://github.com/Noniv/snowflow_demo, commit 5450397), MIT License. Full text:
 *
 * MIT License
 *
 * Copyright (c) 2026 Maksymilian Dendura
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"),
 * to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
 * and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE. */
export { IMPRINT_QUALITY, IMPRINT_SURFACES } from './imprint/plan.js';
export { createImprint } from './imprint/draw.js';
