// What must never get out of a report. Every value here is made up.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { scrubText, scrubNumber, scrubList, scrubFields } from '../src/net/scrub.js';

/** each: [text, pieces that must be gone] */
const gone = cases => { for (const [text, ...pieces] of cases) { const out = scrubText(text, 2000); for (const p of pieces) assert.ok(!out.includes(p), `${JSON.stringify(text)} -> ${JSON.stringify(out)} still has ${p}`); } };

test('address parameters', () => gone([
  ['fetch https://game.example.com/play?player=zzfake&room=abc#secretpart failed', 'zzfake', 'abc', 'secretpart', 'player=', 'example.com'],
  ['at load (https://cdn.example.org/a/b/main.js?token=zzfake:12:34)', 'zzfake', 'example.org'],
  ["open 'https://example.com/?name='zzfake'' now", 'zzfake'],
  ['https:\\/\\/example.com\\/x?u=zzfake', 'zzfake'],
  ['https%3A%2F%2Fexample.com%2F%3Fmail%3Dzzfake', 'zzfake', 'example.com'],
  ['GET /api/me?id=zzfake 500', 'zzfake'], ['GET /api/me?zzfake 500', 'zzfake'],
  ['?a=zzfake', 'zzfake'], ['&b=zzfake', 'zzfake'], ['#access_token=zzfake', 'zzfake'],
  ['body user=zzfake&x=1', 'zzfake'], ['a=1&who=zzfake', 'zzfake'],
  ['password=zzfake', 'zzfake'], ['token: "zzfake"', 'zzfake'], ['Authorization: Bearer zzfakezzfake', 'zzfake'],
  ['jwt eyJmYWtl.eyJmYWtl.c2ln', 'eyJ', 'c2ln'],
  ['https://example.com/u/zzfake.person', 'zzfake'], ['https://example.com/zzfake', 'zzfake'], ['https://zzfake.json', 'zzfake'],
  ['see zzfake.example.tw/path?x=1', 'zzfake'], ['data:text/plain,zzfake', 'zzfake'], ['blob:https://example.com/zzfake', 'zzfake'],
  ['C:\\Users\\zzfake\\game\\a.js', 'zzfake'], ['/home/zzfake/game/a.js', 'zzfake'],
]));
test('names that give it away, and folders', () => gone([
  ['Cookie: sid=zzfake; u=zzfake2', 'zzfake'], ['client_secret=zzfake', 'zzfake'], ['userId=zzfake', 'zzfake'], ['uid: zzfake', 'zzfake'], ['"email":"zzfake"', 'zzfake'],
  ['api-key=zzfake', 'zzfake'], ['www.zzfake.de/home', 'zzfake'], ['"zz fake"@example.com', 'zz', 'fake'], ['/Users/zz fake/a.js', 'zz', 'fake'],
  ['0900 - 000 - 000', '0900', '000'], ['0900_000_000', '0900', '000'], ['0900,000,000', '0900', '000'],
]));
test('places', () => gone([
  ['at 25.033964, 121.564468 fell', '25.03', '121.56', '033964', '564468'],
  ['25.03,121.56', '25.03', '121.56'], ['25.03 121.56', '25.03', '121.56'], ['-33.86/151.20', '33.86', '151.20'], ['25.03，121.56', '25.03', '121.56'],
  ['lat=25.03', '25.03'], ['"lng": 121.5', '121.5'], ['latitude 25', '25'], ['緯度：25.1 經度：121.2', '25.1', '121.2'],
  ['N25.03 E121.56', '25.03', '121.56'], ['25°02\'01"N 121°33\'52"E', "02'", '01"', "33'", '52"'], ['北緯25度2分', '25度', '2分'],
  ['x 121.5644', '5644'], ['tile 16/54897/28049 missing', '54897', '28049'], ['２５．０３３９，１２１．５６４４', '0339', '5644', '０３３'],
]));
test('mail', () => gone([
  ['mail zzfake@example.com now', 'zzfake', 'example.com'], ['zz.fake+tag@mail.example.co.uk', 'fake', 'example'], ['mailto:zzfake@example.com', 'zzfake'],
  ['zzfake@localhost', 'zzfake'], ['zzfake%40example.com', 'zzfake'], ['zzfake%2540example.com', 'zzfake'], ['zzfake＠example．com', 'zzfake', 'example'],
  ['zz\u200bfake@exam\u00adple.com', 'zz', 'fake', 'exam'], ['聯絡：zzfake@example.com。', 'zzfake', 'example'], ['<zzfake@example.com>', 'zzfake'], ['假人@例子.公司', '假人', '例子'],
]));
test('long numbers, ids and machine addresses', () => {
  gone([
    ['call 0900000000', '0900', '0000'], ['0900-000-000', '0900', '000'], ['0900 000 000', '0900'], ['0900.000.000', '0900', '000'], ['(02) 0000-0000', '0000'],
    ['+886 900 000 000', '900 000'], ['０９００００００００', '０９００', '0900'], ['id A100000000', '100000000'], ['order 123456', '123456'],
    ['uuid 00000000-aaaa-4bbb-8ccc-000000000000', 'aaaa', '4bbb'], ['key abcdefgh12345678', 'abcdefgh'],
    ['ip 192.0.2.7', '192.0.2'], ['ip 2001:db8:0:0:0:0:0:1', 'db8'], ['ip 2001:db8::7', 'db8'], ['ip fe80::abcd', 'abcd'], ['mac 02:00:5e:aa:bb:cc', '5e', 'bb'],
  ]);
  assert.equal(scrubText('12345'), '12345', 'five digits stay'); assert.equal(scrubText('123456'), '#', 'six do not');
});
test('what a fix needs stays', () => {
  for (const t of ['WebGPU device lost: Out of memory', "TypeError: Cannot read properties of undefined (reading 'position')", 'textures 412, 310 MB', 'renderer.info.memory is undefined', 'std::bad_alloc', '第 83 秒 30 格'])
    assert.equal(scrubText(t), t);
  assert.equal(scrubText('at https://example.com/a/main-abc.js:12:34'), 'at <網址 main-abc.js>:12:34');
});
test('edges', () => {
  for (const v of [undefined, null, 5, {}, ['a'], true]) assert.equal(scrubText(v), '');
  assert.equal(scrubText(''), ''); assert.equal(scrubText('a\n\tb'), 'a b');
  assert.equal(scrubText('x'.repeat(10) + ' ' + 'y'.repeat(500)).length, 200); assert.equal(scrubText('abcdef', 3), 'abc');
  // cut at the limit of what is read, never leaving half of something
  for (const secret of ['zzfake@example.com', '0900000000']) for (let back = 1; back < secret.length; back++) {
    const out = scrubText('a ' + ' '.repeat(3998 - back) + secret, 9000); assert.ok(!/zz|\d/.test(out), `${secret} cut ${back}: ${out.slice(-40)}`);
  }
  const from = performance.now();
  for (const bad of ['a@'.repeat(2000), 'a.'.repeat(2000), 'a='.repeat(2000), '1 '.repeat(2000), 'a'.repeat(4000), '?'.repeat(4000), '/'.repeat(4000), '1:'.repeat(2000)]) scrubText(bad);
  assert.ok(performance.now() - from < 3000, 'no text takes for ever');
});
test('numbers, lists, fields', () => {
  assert.equal(scrubNumber(3.6), 4); assert.equal(scrubNumber(-1), 0); assert.equal(scrubNumber(900000000), 1e6); assert.equal(scrubNumber(1.26, { digits: 1 }), 1.3);
  for (const v of ['5', NaN, Infinity, null, undefined, {}]) assert.equal(scrubNumber(v), undefined);
  assert.deepEqual(scrubList('no'), []); assert.deepEqual(scrubList(['a', 5, '', 'b', 'c'], undefined, { most: 2 }), ['b', 'c']); assert.deepEqual(scrubList(['a'], undefined, { most: 0 }), []);
  assert.deepEqual(scrubList(['zzfake@example.com']), ['<信箱>']);
  const shape = { fps: v => scrubNumber(v, { max: 1000 }), gpu: v => scrubText(v, 20), errors: v => scrubList(v) };
  assert.deepEqual(scrubFields({ fps: 59.6, gpu: 'Fake GPU', errors: [], name: 'zzfake', __proto__: { x: 1 } }, shape), { fps: 60, gpu: 'Fake GPU' });
  for (const v of [null, 'x', [1]]) assert.deepEqual(scrubFields(v, shape), {});
  assert.deepEqual(scrubFields(Object.create({ fps: 1 }), shape), {}, 'only its own fields');
});
test('the server can copy this one file', () => assert.ok(!/^\s*(import|export .* from)\b/m.test(readFileSync(new URL('../src/net/scrub.js', import.meta.url), 'utf8'))));
