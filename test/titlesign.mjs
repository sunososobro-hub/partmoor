// The title sign on a computer and a phone held both ways: it stays inside the box it is given, with outlines and with plain text.
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const code = readFileSync(new URL('../dist/titlesign.js', import.meta.url), 'utf8'), browser = await chromium.launch();
for (const [width, height] of [[1280, 720], [390, 844], [844, 390]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent('<body style="margin:0;background:#333"><div id="box" style="position:absolute;left:3%;top:4vh;width:min(32vw,52vh);height:calc(min(32vw,52vh)*.667)"></div>');
  await page.addScriptTag({ content: code });
  for (const [text, glyphs] of [['屍戰鬼島'], ['鬼島', { 鬼: { d: 'M100 100H900V900H100z' } }], ['一二三四五六']]) {
    const r = await page.evaluate(([text, glyphs]) => {
      const box = document.getElementById('box'); box.innerHTML = '';
      const svg = Partmoor.createTitleSign({ text, glyphs, parent: box }), a = box.getBoundingClientRect(), b = svg.querySelector('g').getBoundingClientRect();
      return { label: svg.getAttribute('aria-label'), in: b.left >= a.left - 2 && b.top >= a.top - 6 && b.right <= a.right + 2 && b.bottom <= a.bottom + 6, wide: b.width / a.width, high: b.height / a.height };
    }, [text, glyphs]);
    assert.ok(r.in, `${width}x${height} ${text}: inside its box ${JSON.stringify(r)}`);
    assert.ok(Math.max(r.wide, r.high) > 0.8, `${width}x${height} ${text}: fills the box ${JSON.stringify(r)}`);
    assert.equal(r.label, text);
  }
  await page.close();
}
await browser.close(); console.log('titlesign: ok');
