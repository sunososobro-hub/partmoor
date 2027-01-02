// 接線：首頁 → 進場 → 玩 → 暫停 → 存檔。換遊戲時這裡通常不用動，改 config.js 和 game.js。
import { GAME } from './config.js';

if (!globalThis.Partmoor) { document.body.textContent = '還沒複製零件：在遊戲資料夾跑 npm run parts -- <partmoor 的位置>'; throw new Error('no parts'); }
// 先記錄、先有畫面，再載別的
const log = Partmoor.createStartLog(GAME.id);
const words = { slow: '網路有點慢，請稍等…', fail: '載入失敗，可能是斷線了。', reload: '重新整理' };
const load = Partmoor.createLoading({ title: GAME.title, first: 'parts', steps: { parts: { at: .1, next: .9, sec: 5, msg: '載入中…' } }, text: words });
try {
  // 線上那一版優先，拿不到就用 partmoor/ 裡自己帶的。不管哪一邊，全部零件都是同一版
  const [P, { createGame }] = await Promise.all([loadPartmoor(GAME.id, { parts: GAME.parts, pin: GAME.pin, local: './partmoor/', whole: true }), import('./game.js')]);
  run(P, createGame);
} catch (e) { log.noteError(e); load.fail(); throw e; }

function run(P, createGame) {
  const canvas = document.getElementById('view'), pauseButton = document.getElementById('pause');
  const device = P.createDevice(), save = P.createSave(GAME.id), sound = P.createSound(), next = P.createNextStart(`${GAME.id}-next`);
  const stats = GAME.stats ? P.createStats({ game: GAME.id, ...GAME.stats }) : { event() {}, playing() {} };
  const game = createGame({ canvas, sound });
  let place = 'home', unsaved = 0;   // place：home 首頁、enter 進場中、game 在遊戲裡（暫停也算）

  const keep = () => { if (place === 'game') { unsaved = 0; save.set('game', game.state()); } };
  addEventListener('pagehide', keep);

  // 暫停。切到別的分頁也會停；回來要點一下才繼續，手機要有這一下才准出聲音
  const pause = P.createPause({ audio: () => sound.context, onChange(on, why) {
    stats.playing(!on);
    if (on) keep();
    if (on && place === 'game' && why.includes('hidden')) menu.open();
  } });
  pause.add('home');

  const input = P.createInput(canvas, { onLook(dx, dy) { game.look(dx, dy); }, onUnlock() { menu.open(); } });
  input.enabled = false;

  const layout = () => game.resize(screen.width, screen.height, Math.min(2, screen.pixelRatio) * GAME.sharpness[quality.level]);
  const screen = P.createScreen({ onChange() { layout(); } });
  let ready = false;   // createQuality 在做好之前就會先叫一次 apply
  const quality = P.createQuality({ start: log.safe ? GAME.sharpness.length - 1 : device.level, maxLevel: GAME.sharpness.length - 1, storageKey: log.safe ? null : `${GAME.id}-quality`, apply() { if (ready) layout(); } });
  ready = true; layout();

  // 重新整理之後直接進新的一局，或回首頁
  const reload = what => { keep(); next.set(what); location.reload(); };
  const menu = P.createMenu({
    title: '暫停', pause, input, onClose() { pause.resume(); },
    items: [{ label: '重新開始', onClick: () => reload({ fresh: true }) }, { label: '回首頁', onClick: () => reload(null) }],
    quality: { quality, levels: ['精緻', '普通', '省電'], auto: '自動' },
    keys: [['W A S D', '移動'], ['滑鼠', '轉向'], ['Esc', '選單']],
  });
  P.guardTouch([pauseButton], { during: 'playing' });
  P.press(pauseButton, { up(how) { if (!how.cancelled) menu.open(); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !e.repeat && place === 'game') menu.open(); });

  // 重新開始是重新載入後自己進場，那時沒有人點；聲音等下一次碰到才醒
  for (const type of ['pointerup', 'keydown']) addEventListener(type, () => { if (place === 'game' && !pause.paused) sound.start(); });

  const home = P.createHomePage({
    list: P.createModeList, layout: { title: GAME.title, tagline: GAME.tagline, ...GAME.home },
    actions: { resume: { onPick: () => enter(false), hidden: !save.get('game', null) }, play: () => enter(true) },
  });

  /** 從首頁的那一下開始，到場景準備好、遮罩收掉 */
  function enter(fresh) {
    if (place !== 'home') return;
    place = 'enter'; home.element.hidden = true; log.reach('進場中');
    sound.start();   // 一定要在點的當下叫，不然 iPhone 沒聲音
    pause.add('enter'); pause.remove('home'); pause.remove('hidden');
    game.start(fresh ? null : save.get('game', null));
    const progress = P.createProgress({ game: 1 }), steps = { now: { at: 0, next: .15, sec: 3, msg: '準備中…' } };
    const picture = P.createLoading({ title: GAME.title, first: 'now', steps, text: words, slowMs: 20000 });
    P.createEnterCover({
      element: picture.element, share: () => progress.value,
      onShare(k) { steps.now = { ...steps.now, at: k, next: Math.min(.99, k + .15) }; picture.step('now'); },
      onLift() {
        picture.done(); place = 'game'; document.body.classList.add('playing');
        input.enabled = true; log.reach('遊戲中'); stats.event('start');
        pause.remove('enter'); if (pause.paused) menu.open();   // 進場時切走了
      },
    });
    game.load(share => progress.report('game', share));
  }

  const loop = P.createLoop({
    paused: () => pause.paused, drawPaused: true,
    update(dt) { game.step(dt, input.move); log.play(dt); if ((unsaved += dt) >= GAME.saveSeconds) keep(); },
    draw(dt, part) { game.draw(part); },
  });
  const pace = P.createPace();
  let code = 0, frames = 0;   // code：上一格花了幾毫秒
  function frame(ms) {
    requestAnimationFrame(frame);
    if (!pace.take(ms, P.pickRate([[place === 'enter', null], [pause.paused, GAME.fps.paused]], screen.touch ? GAME.fps.phone : null))) return;
    for (let n = pace.ticks({ code, card: null }); n > 0; n--) quality.tick(ms);
    const from = performance.now(); loop.frame(ms); code = performance.now() - from; frames++;
  }

  load.done(); log.reach('首頁'); requestAnimationFrame(frame);
  if (next.take()?.fresh) enter(true);

  // 給測試和瀏覽器主控台看的
  globalThis.debug = { game, pause, save, quality, sound, log, input, parts: P.parts, get place() { return place; }, get frames() { return frames; }, get gap() { return pace.gap; } };
}
