// The template of a new game (template/), the way somebody starts one: copied to an empty folder outside this repo, its parts brought by the
// one command of its README, then played by its own test (upright, sideways, computer; the network shut off). After that: the parts of the CDN come
// first, the shipped ones when it is gone, and nothing is counted unless the game asks for it.
// What goes along, so that a change to any of it runs this test (the template test of npm test looks that none is missing):
//   dist/startlog.js dist/device.js dist/loading.js dist/homepage.js dist/modelist.js dist/enter.js dist/screen.js dist/input.js dist/buttons.js
//   dist/menu.js dist/loop.js dist/pause.js dist/pace.js dist/quality.js dist/sound.js dist/save.js dist/stats.js scripts/vendor.mjs scripts/notices.mjs
//   template/site/index.html template/site/main.js template/site/game.js template/site/config.js template/tools/parts.mjs template/tools/serve.mjs
//   template/test/play.mjs template/test/game.test.js template/package.json template/package-lock.json
import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { createRequire } from 'node:module';
import { tmpdir } from 'node:os'; import path from 'node:path'; import { serve } from '../tools/fingers.mjs';
const need = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url), { chromium } = need('playwright'), root = new URL('../', import.meta.url).pathname;
const dir = mkdtempSync(path.join(tmpdir(), 'new-game-')), pm = path.join(dir, 'partmoor'), game = path.join(dir, 'my-game');
const run = (cwd, cmd, ...args) => execFileSync(cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, INIT_CWD: cwd, NODE_OPTIONS: '', PLAYWRIGHT: need.resolve('playwright') } });
let site, br;
try {
  // vendor.mjs copies only from a clean checkout: one of its own, so this also runs while somebody is working here
  cpSync(root, pm, { recursive: true, filter: f => !/^(\.git|node_modules|demo|docs|shots)(\/|$)/.test(path.relative(root, f)) });
  run(pm, 'git', 'init', '-q'); run(pm, 'git', 'add', '-A'); run(pm, 'git', '-c', 'user.name=test', '-c', 'user.email=test@localhost', 'commit', '-qm', 'test');
  cpSync(path.join(pm, 'template'), game, { recursive: true });
  run(game, process.execPath, 'tools/parts.mjs', '../partmoor'); run(game, 'npm', 'test'); run(game, process.execPath, 'test/play.mjs', ...(process.env.SHOTS ? [path.resolve(process.env.SHOTS)] : []));

  site = await serve(path.join(game, 'site')); br = await chromium.launch({ args: ['--no-sandbox'] });
  const config = readFileSync(path.join(game, 'site/config.js'), 'utf8'), pin = /pin: '([0-9a-f]{40})'/.exec(config)[1], { version } = JSON.parse(readFileSync(path.join(pm, 'package.json'), 'utf8'));
  /** online: what the CDN has is called 99.0.0, so one can see where the parts came from. asked: every address but the game's own; sent: what was posted */
  async function open({ online, stats }) {
    const cx = await br.newContext(), p = await cx.newPage(), net = { online, asked: [], sent: [], errs: [] }; p.on('pageerror', e => net.errs.push(e.message));
    await p.addInitScript(() => { navigator.sendBeacon = () => false; });   // it posts by fetch then, whose text can be read here
    p.on('request', r => { if (r.method() !== 'GET') net.sent.push(r.postData()); });
    await p.route(u => u.hostname !== '127.0.0.1', r => {
      const url = r.request().url(); net.asked.push(url); if (!net.online) return r.abort();
      if (/\/main\/versions\.json$/.test(url)) return r.fulfill({ json: { default: null } });
      const parts = [...url.matchAll(/@([0-9a-f]{40})\/dist\/(\w+)\.js/g)]; if (!parts.length || parts.some(m => m[1] !== pin)) return r.fulfill({ status: 404 });
      return r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: parts.map(m => readFileSync(path.join(pm, 'dist', m[2] + '.js'), 'utf8').replaceAll(version, '99.0.0')).join('\n') });
    });
    if (stats) await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: config.replace('stats: null', "stats: { url: '/api/ev' }") }));
    await p.goto(site.url); await p.waitForFunction(() => window.debug); return { p, net, from: () => p.evaluate(() => [...new Set(Object.values(debug.parts))]) };
  }
  const enter = async p => { await p.click('.pm-mode:has-text("開始")'); await p.waitForFunction(() => debug.place === 'game'); };

  const a = await open({ online: true }); assert.deepEqual(await a.from(), ['99.0.0'], 'the parts of the CDN come first'); await enter(a.p);
  assert.deepEqual(a.net.sent, [], 'nothing is sent unless the game asks for it'); assert.ok(a.net.asked.every(u => /^https:\/\/(raw\.githubusercontent\.com|cdn\.jsdelivr\.net)\//.test(u)), a.net.asked.join());
  a.net.online = false; await a.p.reload(); await a.p.waitForFunction(() => window.debug); assert.deepEqual(await a.from(), [version], 'the line is gone: the shipped ones, all of them'); await enter(a.p); assert.deepEqual(a.net.errs, []);

  const b = await open({ online: false, stats: true }); await enter(b.p); await Promise.all([b.p.waitForRequest(r => r.method() === 'POST'), b.p.evaluate(() => dispatchEvent(new Event('pagehide')))]);
  const sent = b.net.sent.map(t => JSON.parse(t)); assert.ok(sent.length && sent.every(s => s.game === 'my-game' && s.dev === 1), 'asked for, it counts, and this computer is no player'); assert.ok(sent.some(s => s.ev.some(e => e[0] === 'start')), JSON.stringify(sent)); assert.deepEqual(b.net.errs, []);

  // a shipped part is missing and there is no network: a button to try again, not a dark screen
  const c = await (await br.newContext()).newPage(); await c.route(u => u.hostname !== '127.0.0.1' || u.pathname.endsWith('/loop.js'), r => r.abort()); await c.goto(site.url); await c.waitForSelector('.pm-load.err button', { timeout: 20000 });
  assert.equal(await c.locator('.pm-load.err button').innerText(), '重新整理');
} finally { await br?.close(); site?.close(); rmSync(dir, { recursive: true, force: true }); }
console.log('template: ok');
