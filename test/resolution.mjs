// `resolution` on a real canvas, on a computer and a phone held both ways: more pixels while there is time, back when there is none.
import { createServer } from 'node:http'; import { readFileSync } from 'node:fs'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');

const server = createServer((req, res) => {
  const [type, body] = req.url === '/resolution.js' ? ['text/javascript', readFileSync(new URL('../dist/resolution.js', import.meta.url))]
    : ['text/html', '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><canvas style="width:100vw;height:100vh"></canvas><script src="resolution.js"></script>'];
  res.writeHead(200, { 'content-type': type }); res.end(body);
}).listen(0);
const browser = await chromium.launch();
try {
  for (const options of [{}, devices['iPhone 13'], devices['iPhone 13 landscape']]) {
    const { defaultBrowserType, ...device } = options, page = await (await browser.newContext(device)).newPage();
    await page.goto(`http://localhost:${server.address().port}/`);
    const got = await page.evaluate(() => {
      const canvas = document.querySelector('canvas'), sharp = Partmoor.createResolution({ base: .6, max: .85 }), beat = 1000 / 30;
      const size = () => { canvas.width = Math.round(innerWidth * Math.min(devicePixelRatio, 1.5) * sharp.pixels); return canvas.width; };
      let now = 0; const run = card => { for (let i = 0; i < 2000; i++) if (sharp.tick(now += beat, { gap: beat, beat, code: 5, card })) size(); return canvas.width; };
      return { start: size(), fast: run(8), slow: run(40), full: Math.round(innerWidth * Math.min(devicePixelRatio, 1.5) * .85) };
    });
    assert.equal(got.fast, got.full, JSON.stringify(got)); assert.ok(got.fast > got.start, JSON.stringify(got)); assert.equal(got.slow, got.start, JSON.stringify(got));
  }
  console.log('resolution: ok');
} finally { await browser.close(); server.close(); }
