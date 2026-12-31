// forest: repeatable chance by place, shared by the rules, the drawing and the bank.
import { smoothBetween as smooth } from '../../../base/math.js';

export const hash = (x, z, salt) => { let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(salt | 0, 1442695041) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); n = Math.imul(n ^ n >>> 15, 1911520717); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export const noise = (x, z, salt) => { const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j), a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const pickOf = (list, r) => { let sum = 0; for (const [, w] of list) sum += w; r *= sum; for (const [k, w] of list) if ((r -= w) < 0) return k; return list[list.length - 1][0]; };
