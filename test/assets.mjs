// dist/assets.js in real Chromium, on a computer and a phone held both ways: the browser's own fetch, its cache modes and relative addresses, with the store up and down.
import assert from 'node:assert/strict'; import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const REF = 'a'.repeat(40), pages = { '/lib/v/g/version.json': { ref: REF }, [`/lib/r/${REF}.json`]: { files: { 'm/lamp.glb': '1.glb', 'm/lamp_far.glb': '2.glb' } } };
let down = false;
const server = createServer((req, res) => {
  const [status, type, body] = req.url === '/assets.js' ? [200, 'text/javascript', readFileSync(new URL('../dist/assets.js', import.meta.url))]
    : down && req.url.startsWith('/lib/') ? [503, 'text/plain', ''] : pages[req.url] ? [200, 'application/json', JSON.stringify(pages[req.url])]
    : req.url === '/' ? [200, 'text/html', '<!doctype html><meta name="viewport" content="width=device-width"><script src="assets.js"></script>'] : [200, 'text/plain', req.url];
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body);
}).listen(0);
const br = await chromium.launch({ args: ['--no-sandbox'] });
const shapes = { computer: { viewport: { width: 1200, height: 700 } }, upright: { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } };
try {
  for (const [name, shape] of Object.entries(shapes)) {
    const cx = await br.newContext(shape), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://localhost:${server.address().port}/`);
    const run = () => p.evaluate(async () => {
      const said = [], a = Partmoor.createAssets({ base: 'lib/', game: 'g', slots: { lamp: 'm/lamp.glb' }, copies: { 'm/lamp.glb': 'copy/lamp.glb' }, onError: m => said.push(m) });
      return { urls: await a.urls('lamp', { level: 'far' }), got: await a.load('lamp', { read: d => new TextDecoder().decode(d) }), said: said.length };
    });
    down = false; assert.deepEqual(await run(), { urls: ['lib/o/2.glb', 'lib/o/1.glb', 'copy/lamp.glb'], got: '/lib/o/1.glb', said: 0 }, name);
    down = true; assert.deepEqual(await run(), { urls: ['copy/lamp.glb'], got: '/copy/lamp.glb', said: 1 }, name + ': the store is down');
    assert.deepEqual(errs, []); await cx.close(); console.log(`${name}: ok`);
  }
} finally { await br.close(); server.close(); }
console.log('assets: ok');
