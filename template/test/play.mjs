// 從頭玩一遍：手機直拿、橫拿用真的手指，電腦用滑鼠和鍵盤。npm run test:play；要圖：npm run test:play -- shots
// 全程擋掉外面的網路，所以也證明斷網時自己帶的那份零件跑得起來。
import { createRequire } from 'node:module'; import fs from 'node:fs';
import { fingers, serve } from './partmoor/fingers.mjs'; import { GAME } from '../site/config.js';
const root = new URL('../site', import.meta.url).pathname, out = process.argv[2], { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const RESUME = '.pm-mode:has-text("繼續")', PLAY = '.pm-mode:has-text("開始")', GO_ON = '.pm-resume';
const offline = page => page.route(u => u.hostname !== '127.0.0.1', r => r.abort());

/** how：{press(選擇器), walk()：往前走約一秒, pause(), shot(名字)}，三種拿法各自的手 */
async function walkthrough(page, how, check, phone) {
  const state = () => page.evaluate(() => ({ ...debug.game.state(), place: debug.place, paused: debug.pause.paused })), inGame = () => page.waitForFunction(() => window.debug?.place === 'game' && !debug.pause.paused);
  const middle = s => page.locator(s).first().boundingBox().then(b => [b.x + b.width / 2, b.y + b.height / 2]);
  /** 中間那一格隔了幾毫秒。看間隔不看一秒幾格：慢的機器跑不滿 */
  const gap = () => page.evaluate(() => new Promise(done => { const all = []; let was = debug.frames; requestAnimationFrame(function look() { if (debug.frames !== was) { was = debug.frames; all.push(debug.gap); } if (all.length < 9) requestAnimationFrame(look); else done(all.slice(2).sort((a, b) => a - b)[3]); }); }));
  const press = async s => how.press(await middle(s)), shot = async n => { await page.waitForFunction(() => !document.querySelector('.pm-load')); await how.shot(n); };   // 遮罩淡完才拍

  await page.waitForSelector(PLAY); check(await page.locator(RESUME).count() === 0 || !await page.locator(RESUME).isVisible(), '第一次來：沒有「繼續」');
  check(await page.evaluate(n => n.every(p => Partmoor.parts[p]), GAME.parts), '零件都在'); await shot('home');
  await press(PLAY); check(await page.evaluate(() => debug.place) === 'enter', '按下去就進場'); await inGame();
  check((await state()).far === 0, '還沒碰就不會動');
  await how.walk(); const walked = await state(); check(walked.far > .5, `走得動：${walked.far.toFixed(1)} 公尺`); await shot('game');
  if (phone) { const ms = await gap(); check(ms > 1000 / GAME.fps.phone - 4.5, `玩的時候鎖 ${GAME.fps.phone} 格：隔 ${ms.toFixed(0)} 毫秒`); }

  await how.pause(); await page.waitForSelector(GO_ON); check((await state()).paused, '暫停'); await shot('pause');
  const still = await state(), slow = await gap(); check(slow > 1000 / GAME.fps.paused - 10, `暫停時降到 ${GAME.fps.paused} 格：隔 ${slow.toFixed(0)} 毫秒`); check((await state()).far === still.far, '暫停時不會動');
  await press(GO_ON); await inGame(); check(!await page.locator(GO_ON).isVisible(), '繼續'); await how.walk(); check((await state()).far > still.far, '繼續之後還走得動');

  // 鎖住的滑鼠可能在放手之後才送到最後一下轉向：方向比「離開那一刻」，位置和距離比放手時，自己會動就是錯
  const stopped = await state(); await page.evaluate(() => addEventListener('pagehide', () => sessionStorage.setItem('left', JSON.stringify(debug.game.state()))));
  await page.reload(); await page.waitForSelector(RESUME); const left = await page.evaluate(() => JSON.parse(sessionStorage.getItem('left')));
  const last = await page.evaluate(() => debug.log.last); check(last.step === '遊戲中' && !last.open && last.seconds > 0, `開場紀錄：上次走到「${last.step}」，是自己離開的`);
  await press(RESUME); await inGame(); const after = await state();
  const other = (a, b, keys) => keys.filter(k => Math.abs(a[k] - b[k]) > 1e-9).map(k => `${k} ${a[k]} → ${b[k]}`), moved = [...other(stopped, left, ['x', 'y', 'far']), ...other(left, after, ['x', 'y', 'angle', 'far'])];
  if (left.angle !== stopped.angle) console.log(`      放手後又轉了 ${left.angle - stopped.angle}`);
  check(!moved.length, `重新載入後還在原地${moved.length ? '：' + moved.join('、') : ''}`); await shot('again');

  // 選單的「重新開始」：重新載入後不經過首頁，從零開始
  await how.pause(); await page.waitForSelector(GO_ON); await page.evaluate(() => { window.old = true; }); await press('.pm-item:has-text("重新開始")');
  await page.waitForFunction(() => !window.old); await inGame(); check((await state()).far === 0, '重新開始：直接進新的一局');
  // 切到別的分頁再回來：停著，選單開著等人點
  await page.evaluate(() => { const was = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden'); Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', was); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForSelector(GO_ON); check((await state()).paused, '切走再回來是暫停的'); await press(GO_ON); await inGame(); check(true, '點一下就繼續');
}

let bad = await fingers({ root, out, exit: false, ready: '.pm-home', async play(f) {
  await offline(f.page); await f.get(() => { localStorage.clear(); sessionStorage.clear(); }); await f.page.evaluate(() => { window.old = true; }); await f.page.reload(); await f.page.waitForFunction(() => !window.old && window.debug);
  const how = {
    press: at => f.tap(...at), shot: f.shot,
    async walk() { const [x, y] = [f.W * .22, f.H * .7]; await f.down(x, y); await f.move(x + 3, y - 25); await f.move(x + 6, y - 50); await f.page.waitForTimeout(700); await f.up(); await f.swipe(f.W * .75, f.H * .5, 60); },
    async pause() { await f.clear('#pause', ['#far']); await f.tapOn('#pause'); },
  };
  await walkthrough(f.page, how, f.check, true);
  await f.turn(); await f.page.waitForFunction(() => Math.abs(document.getElementById('view').width / document.getElementById('view').height - innerWidth / innerHeight) < .02);
  await f.clear('#pause', ['#far']); await how.pause(); await f.page.waitForSelector(GO_ON); f.check(true, '玩到一半轉向，畫面跟上、按鈕還按得到');
} });

const site = await serve(root), browser = await chromium.launch({ args: ['--no-sandbox'] }), page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', 'desk: ' + what); };
try {
  page.on('pageerror', e => check(false, 'page error ' + e.stack)); await offline(page); await page.goto(site.url);
  if (out) fs.mkdirSync(out, { recursive: true });
  await walkthrough(page, {
    press: at => page.mouse.click(...at),
    async shot(n) { if (out) await page.screenshot({ path: `${out}/desk-${n}.jpg`, type: 'jpeg', quality: 86 }); },
    async walk() { await page.keyboard.down('w'); await page.waitForTimeout(700); await page.keyboard.up('w'); const [x, y] = [600, 400]; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y, { steps: 5 }); await page.mouse.up(); },
    pause: () => page.keyboard.press('Escape'),
  }, check, false);
} catch (e) { check(false, 'stopped: ' + e.stack); } finally { await browser.close(); site.close(); }
console.log(bad ? 'FAILED ' + bad : 'play: ok'); process.exit(bad ? 1 : 0);
