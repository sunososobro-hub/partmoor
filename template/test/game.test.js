// 不用瀏覽器的檢查：npm test
import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
import { GAME } from '../site/config.js'; import { FIELD, readBlock, stepBlock } from '../site/game.js';
const at = f => new URL('../site/partmoor/' + f, import.meta.url);

test('零件都複製了、同一版，pin 就是那一版', () => {
  assert.ok(existsSync(at('VERSION')), '先跑 npm run parts -- <partmoor 的位置>');
  const [version, commit] = readFileSync(at('VERSION'), 'utf8').split('\n');
  assert.equal(GAME.pin, commit, 'pin 和 partmoor/ 不是同一版：npm run parts');
  for (const p of GAME.parts) assert.ok(readFileSync(at(p + '.js'), 'utf8').startsWith(`/* ${version} `), `${p} 不是 ${version}：npm run parts`);
});
test('名字是統計和存檔收得下的', () => assert.match(GAME.id, /^[a-z0-9-]{1,32}$/));
test('方塊照自己的方向走，走不出場地', () => {
  let b = stepBlock(readBlock(null), { x: 0, y: 1 }, .5); assert.deepEqual([b.x, b.y, b.far], [0, 2, 2]);
  b = stepBlock({ ...readBlock(null), angle: Math.PI / 2 }, { x: 0, y: 1 }, .5); assert.ok(Math.abs(b.x - 2) < 1e-9 && Math.abs(b.y) < 1e-9);
  assert.equal(stepBlock({ ...b, x: FIELD }, { x: 0, y: 1 }, 1).x, FIELD);
});
test('壞掉的存檔就從頭', () => { for (const v of [null, 5, {}, { x: 1, y: 2, angle: null, far: 0 }]) assert.deepEqual(readBlock(v), { x: 0, y: 0, angle: 0, far: 0 }); });
