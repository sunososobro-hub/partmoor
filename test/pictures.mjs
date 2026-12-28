// The worker of `pictures` is made from text: only a real browser shows that it starts, reads a relative address and hands the pixels back.
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP4z8DwH4QZYAwAR8oH+WdZbrcAAAAASUVORK5CYII=', 'base64');
const server = createServer((req, res) => {
  const [type, body] = req.url === '/a.png' ? ['image/png', png] : req.url === '/pictures.js' ? ['text/javascript', readFileSync(new URL('../dist/pictures.js', import.meta.url))] : ['text/html', '<!doctype html><script src="pictures.js"></script>'];
  res.writeHead(200, { 'content-type': type }); res.end(body);
}).listen(0);
const browser = await chromium.launch();
try {
  for (const options of [{}, devices['iPhone 13'], devices['iPhone 13 landscape']]) {
    const { defaultBrowserType, ...device } = options, page = await (await browser.newContext(device)).newPage();
    await page.goto(`http://localhost:${server.address().port}/`);
    const got = await page.evaluate(async () => {
      const p = Partmoor.createPictures(), pixels = await p.read('a.png', 4), blob = await (await fetch('a.png')).blob(), small = await p.open(blob, {}, 1);
      return { length: pixels?.length, red: pixels?.[0], width: small.width, height: small.height };
    });
    assert.equal(got.length, 64, JSON.stringify(got)); assert.ok(got.red > 0, JSON.stringify(got)); assert.equal(got.width, 1); assert.equal(got.height, 1);
  }
  console.log('pictures: ok');
} finally { await browser.close(); server.close(); }
