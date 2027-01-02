# 操作、版面、主迴圈（`src/control/`）

零件：`screen` `input` `buttons` `pause` `loop` `pace` `menu` `drivepad` `modelist` `spots` `sideways` `homepage` `interact` `mapview`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 操作、按鈕

```js
const input = Partmoor.createInput(canvas, { onLook(dx, dy) { yaw -= dx; pitch -= dy; }, onUnlock() { pause.add('menu'); } });
const { x, y, amount } = input.move;   // 每格讀：x 右、y 前、amount 0 到 1

Partmoor.guardTouch([fireButton]);     // 按住不會跳出「全選」
Partmoor.press(fireButton, { down() {}, move(dx, dy) {}, up({ tap, cancelled }) { if (!cancelled) shoot(); } });
```

## 電腦、手機直拿、手機橫拿

```js
const screen = Partmoor.createScreen({ onChange(now, before) { layout(); } });   // 大小、拿法、手指或滑鼠變了才叫；now.kind 是 'computer'、'upright'、'sideways'
camera.aspect = screen.aspect; camera.fov = screen.fov({ across: 75, min: 60, max: 80 }); camera.updateProjectionMatrix();

const input = Partmoor.createInput(canvas, { onLook, onTap(x, y) { grabAt(x, y); } });   // 只算手指短短點一下；滑動、按鈕、滑鼠都不算

const action = Partmoor.placeAction(actButton, { side: screen.touch ? 'right' : 'center', avoid: [caption, gauge] });   // 會擋到字幕或儀表就自己往上移
action.side = 'center';   // 之後可以換邊
```

- 視角範圍、抓取距離、閉氣秒數這類手感數值由遊戲決定，不放在這裡。`screen.fov` 的數字只是預設值。
- 頁面的 viewport 要有 `viewport-fit=cover`，避開瀏海才有作用。
- `placeAction` 只管位置，按鈕的大小和樣子寫在遊戲的 CSS；要藏起來就用 `hidden`。

## 直拿也畫成橫的

有些手機鎖直向、或在別的 app 裡開，網頁轉不過來。`sideways` 把遊戲那一層（預設 `<body>`）轉 90 度畫在直的網頁上，視窗大小、手指座標、元素的框、樣式的直橫條件都照轉過的畫面給，零件和遊戲不用自己換算。只引入不做事；電腦和平板呼叫了也什麼都不改。

```html
<script src="partmoor/sideways.js"></script>
<script>const sideways = Partmoor.createSideways({ sideKey: 'mygame-side' });</script>   <!-- 最先做，在別的程式讀大小之前 -->
```

```js
sideways.hold('portrait');    // 這一頁要照手機拿法看（首頁、設定）；'landscape'（預設）再轉回橫的。哪一頁要哪一種由遊戲決定
sideways.turned;              // 'left'、'right' 或 null；phone 是不是手機
sideways.turnRound();         // 「畫面上下顛倒」的按鈕：換邊並記住（sideKey）
sideways.start();             // 開始遊戲的按鈕裡叫：全螢幕並鎖橫向（做得到的瀏覽器才有）；玩家 leave() 過就不動
sideways.enter(); sideways.leave();   // 全螢幕鈕；該不該顯示看 fullscreenMissing，iPhone Safari 看 fullscreenRefused
sideways.onBeforeTurn((next, before) => {});   // 換邊、轉、不轉之前；之後按著的手指會收到 pointercancel
sideways.onTurn((next, before) => {});         // 之後
// 也可以在 createSideways 的參數給 onBeforeTurn、onTurn：裝上時就要轉的話，它們在回傳之前就會被叫到
```

- 參數（`SIDEWAYS_DEFAULTS`）：`hold`、`target`（轉哪個元素）、`sideKey`、`followHand`、`hint`／`hintMs`／`hintClass`（`false` 不說；自己的 class 蓋得掉內建樣子）、`tapToEnter`（點畫面就進全螢幕，點連結不算）、`phoneSide`、`keyboardGap`、`sliderThumb`。
- **裝在最前面、整頁一份、中途不換。** 第二次呼叫（或第二份 partmoor）拿到同一個，參數不看。線上載入會比別的程式晚，遊戲應該複製固定版本。
- `@media`、`matchMedia` 的寬高直橫會對調（裝上之前就拿到的 `matchMedia` 物件不會）。
- 遊戲**自己**樣式裡的 `vw`、`vh`、`env()` 仍照直的網頁算，要改寫成下面約定的變數，例如 `--vw: var(--pm-vw, 1vw); --safe-left: var(--pm-safe-left, env(safe-area-inset-left, 0px));` 再讀自己的名字。打包時自動替換的工具（主遊戲的 `turn-loader`）可以照跑：零件自己設變數的那幾行不會被換到。
- `touch-action: pan-y` 在轉過的畫面裡方向不同，遊戲自己的捲動區寫 `touch-action: var(--pm-pan-y, pan-y)`。
- 遊戲的東西要全部在 `target` 裡面、一個畫面放得下（整頁不能捲）。滑桿（`input[type=range]`）和直向捲動清單由零件代動手指。
- **沒換算到的**：`elementFromPoint`、`visualViewport`、`documentElement.clientWidth/Height`、`screen.*`、`getClientRects`、`Range` 的框、`IntersectionObserver`、橫向捲動清單、`aspect-ratio` 條件、`screenX/Y`、陀螺儀數值；自己 `new PointerEvent({clientX})` 造的事件會被換兩次。
- **轉不了的**：系統鍵盤、系統對話框和分享面板、掛在 `<html>` 上的元素、`dialog.showModal` 和 popover。
- 一起用的零件要 0.53.0 以上（樣式讀 `--pm-` 變數的那版），更舊的瀏海會用錯邊。
- 範例 `demo/sideways.html`。手指測試在 `test/phone.mjs`（`test/sideways-play.mjs`）；iOS、App 內建瀏覽器、真機都還沒試。

## 轉橫時的約定

零件靠下面這組公開約定知道畫面有沒有轉；`sideways` 照它做，遊戲自己轉畫面也要照做。誰沒設，什麼都不變。

| 誰轉的畫面要做的事 | 內容 |
|---|---|
| `<html data-pm-turned="left">` 或 `"right"` | `left`：畫面的左緣在網頁上緣（手機往左躺）；沒轉就拿掉 |
| 座標與大小講畫面的 | `clientX/Y`、`pageX/Y`、`getBoundingClientRect()`、`innerWidth/Height`；`position:fixed` 的東西排在畫面裡。打字時 `innerWidth/Height` 維持鍵盤出來前的值 |
| `<html>` 上設變數 | `--pm-safe-top`、`-right`、`-bottom`、`-left`（畫面那一邊實際碰到的 `env()`）、`--pm-vw`（畫面寬的百分之一；`sideways` 另給 `--pm-vh` 和 `d`、`s`、`l` 開頭的版本、`--pm-pan-y`）；把畫面往網頁上方推開鍵盤時設 `--pm-turn-shift`（px）。都設在 `<html>` 的 `style` 上 |
| 每次改變後 | 在 `window` 發 `resize` |
| 鍵盤 | 打字處在 `[data-pm-keyboard]` 裡面的（`boardview`）自己避開鍵盤，不要替它推 |

- 零件的樣式一律寫 `var(--pm-safe-top, env(safe-area-inset-top, 0px))`、`calc(70 * var(--pm-vw, 1vw))`，四邊各自寫全（打包時換 `env()` 的工具才認得到）；`test/turned.test.js` 會抓。
- `@media` 和 `matchMedia`（`dash`、`caption` 的矮螢幕版）問到的仍是直的網頁，要由轉畫面的那一方處理（`sideways` 有處理）。
- 測試：`fingers` 看到這個屬性就用畫面座標操作（`docs/tools.md`）。

## 主迴圈

```js
const loop = Partmoor.createLoop({ paused: () => pause.paused, update(dt) { step(dt); }, draw(dt, part) { render(); } }); loop.start();
```

## 固定幀數

```js
const pace = Partmoor.createPace();
function frame(ms) {
  requestAnimationFrame(frame);
  if (!pace.take(ms, isPhone ? Partmoor.pickRate([[paused, 10], [loading, null]], 30) : null)) return;   // 沒輪到就整格跳過
  for (let n = pace.ticks({ code, card }); n > 0; n--) quality.tick(ms);   // 不能直接叫 quality.tick：鎖 30 看起來就像手機很慢
  step(); if (pace.wantsPicture()) draw();
}
pace.cover(panel, 'part'); pace.cover(panel, null);      // 面板開、關；'all' 是整個蓋住，完全不畫
```

## 遊戲中的選單

```js
const menu = Partmoor.createMenu({
  title: '遊戲名', pause, input,                    // createPause()、createInput()：開著時暫停、收走操作
  items: () => [{ label: '換視角', key: 'V', onClick: turn }, { label: '靜音', keep: true, onClick: mute }, { node: searchBox }],
  more: [{ label: '設定', onClick: settings }],
  bottom: [{ label: '顯示幀率', onClick: fps }],     // 「更多」裡的最下面
  quality: { quality, levels: ['高', '中', '低'] },   // createQuality()；或 { options, value, pick }
  keys: [['WASD', '走'], ['V', '換視角']],           // 只給滑鼠看
  links: [{ label: 'GitHub', icon: 'github', href }, { label: 'Support', icon: 'heart', href: sponsorUrl }],  // 沒有 href 的不顯示
});
gear.onclick = () => menu.toggle();
```

按一顆按鈕選單就關上（`keep: true` 的留著）。`node` 放遊戲自己的東西（搜尋框之類）。字和狀態變了叫 `refresh()`。範例 `demo/menu.html`。

電腦寬螢幕要一眼找得到：加 `panels`，換成三欄（滑鼠、且選單至少 960×560 才換；手指和窄視窗照舊）。

```js
panels: {
  nav: { compass: () => ({ heading: 45, text: '臉朝東北' }),   // 度數，或 null 不畫
         items: () => [{ node: whereBox }, { node: searchBox }], places: () => [{ label: '燈塔', onClick: go }] },
  help: { mouse: [['left', '攻擊'], ['right', '瞄準']] },       // 'left' 'right' 'wheel' 'move'
},
```

- 左欄 `nav`、中欄「繼續（Esc）」＋`items`＋`more`＋`bottom`（預設展開，「收起」可收）、右欄 `keys`＋滑鼠；底列畫質和連結。空的欄不出現。欄名用 `nav.title`、`menu.title`、`help.title` 換。
- `items`、`more`、`bottom`、`nav.items`、`nav.places` 給函式時會收到 `{ desk }`，同一樣東西兩種版面可以放不同地方。
- 畫質的「目前套用」：用 `createQuality` 的自動算；自己給 `options` 的再給 `applied: () => '中'`。

## 首頁模式清單

```js
const modes = Partmoor.createModeList({
  parent: host,                 // 填滿這個框；框的 font-size 就是字多大。標題、背景圖由遊戲放
  items: () => [{ id: 'play', label: '開始', onPick: start },
    { id: 'resume', label: '繼續', hidden: !going, onPick: goOn },
    { id: 'hard', label: '挑戰', sub: '開發中', stat: 'home-hard', onPick: hard }],
  selected: 'play',             // 一開始亮哪一列
  footer: creditNode,           // 清單下面自由放一格；也能之後往 modes.footer 裡放
  colors: { accent: '#b3261e' },
});
modes.update({ items });        // 加模式、改副字只改資料
```

- 滑鼠移上去或上下鍵換列，Enter／點擊進入；手指點一下就進，鍵帽不出現。
- 遊戲自己攔鍵盤（例如首頁蓋著時不讓按鍵傳出去）：給 `keyboard: false`，在自己的監聽裡叫 `modes.key(event)`；有對話框開著就不要叫。
- 放不下時清單自己捲，亮的那列保持在框內。範例 `demo/modelist.html`（`?more=12` 多放幾列）。
- 分組（兩層）：項目給 `items: [...]` 就是一組，點組名展開，同時只開一組；一開始開 `open` 那組，沒給就開 `selected` 所在的那組。組裡沒有東西可看時整組不出現；`id` 全部不能重複；只有兩層。
- 單一列要別的顏色：那一列給 `color`。
- 通知：`onSelect(id)` 換了亮的那一列，`onOpen(id)` 換了展開的那一組（收起來是 `null`）。

## 首頁版型

```js
const home = Partmoor.createHomePage({
  parent: host, list: Partmoor.createModeList,      // 清單零件由遊戲傳進來
  layout: {                                         // 純資料，可以整段放 JSON；沒寫的區塊就不出現
    background: { image: 'bg.jpg', at: '45% 50%', upright: '80% 50%' },   // 橫的、直的各看圖的哪裡
    title: '遊戲標題', tagline: { text: '一句話', only: 'upright' },
    selected: 'play',
    modes: [
      { id: 'resume', label: '繼續' },
      { id: 'story', label: '故事', items: [{ id: 'play', label: '開始', color: '#b3261e' }, { id: 'hard', label: '挑戰', sub: '測試中' }] },
      { id: 'calm', label: '放鬆', background: { image: ['https://…/bay.jpg', 'bay.jpg'], at: '60% 50%' }, items: [{ id: 'dive', label: '浮潛' }] },   // 選到這組就換圖
      { id: 'race', label: '賽車', hidden: true },   // 先收起來
      { id: 'settings', label: '設定', stat: 'home-settings', background: 'keep' },   // 沿用目前那張
    ],
    foot: [{ node: 'progress' }, { text: 'v1.2' }],
    corners: { 'top-right': [{ text: '更多遊戲', href: 'https://…' }, { badge: ['輔', '15'], label: '輔15 級' }], bottom: [{ text: '純屬虛構' }] },
  },
  actions: { play: start, resume: { onPick: goOn, hidden: !going }, hard: hard, race: race, settings: openSettings },
});
home.slot('progress').append(bar);                  // {node: 名字} 是留給遊戲的格子，重畫也不換
home.update({ actions });                           // 遊戲狀態變了（例如有得繼續）
```

- 增刪、排序、改名、隱藏都只改 `layout`；加一種新動作才要在 `actions` 寫程式。代號預設是 `id`，要兩列做同一件事就給 `action`。遊戲不認得的代號不畫，console 會提醒。
- `hidden` 兩邊任一邊說藏就藏；`actions` 給的 `sub` 蓋過設定的，給空字串就是不要副字。
- **選到哪一列就換哪張圖**：組和列都可以寫 `background`（格式同整頁的）。用這一列的，沒有就用那一組的，再沒有就用整頁的；`'keep'` 是沿用目前那張。都不寫就一直是整頁那張。滑鼠移過去、上下鍵、點組名都會換；手機點一列直接進入，所以手機靠點組名換。
- 圖載好才淡入（`fade` 秒，預設 0.25；系統設「減少動態」就直接換），載入中和載不到都留著舊圖，連續切換以最後選的為準。一開始只載看得到的那張，其他看得到的列等它出來、瀏覽器閒下來才一張一張預載，藏起來的列不載。
- `image` 可以給好幾個網址，前面的載不到就換下一個（例如先遠端、再隨站那份）。
- 標題要自己畫（例如 `titlesign`）：`title: { node: 'title' }`，再往 `home.slot('title')` 放。
- 鍵盤、分組的規則同上面的模式清單；遊戲自己攔鍵盤就給 `keyboard: false`，叫 `home.key(event)`。
- 範例 `demo/homepage.html`；換圖的樣子 `demo/homepage-background.jpg`（電腦、橫拿、直拿）。

## 手機開車面板

```js
const pad = Partmoor.createDrivePad({
  press: Partmoor.press, speed: () => car.speed,           // 公尺／秒，倒車是負的
  labels: { wheel: '方向', gas: '油門', brake: '煞車' },
  deadZone: 0.08, classes: { wheel: 'my-wheel', gas: 'my-gas', brake: 'my-brake', pressed: 'on' },
});
pad.hidden = !screen.touch || !inCar;                       // 下車、開選單：藏起來並放開
Partmoor.stepDrive(state, pad.step(state.speed), spec, dt); // 每格：{ throttle, steer, handbrake }
```

- `wheel`、`gas`、`brake` 放哪裡、多大由遊戲的 CSS 決定（預設 `position:relative`，要自己改成 `fixed`／`absolute`）；一個 class 的規則就蓋得掉內建樣子。顏色：`--pad-glass`、`--pad-line`、`--pad-ink`、`--pad-lit`。
- `css: false` 不放內建樣子：遊戲的 CSS 要自己寫 `touch-action:none`、`[hidden]`、旋鈕照 `--steer` 的位置。
- 長按會跳選字的手機：`Partmoor.guardTouch([pad.wheel, pad.gas, pad.brake])`。
- 切到背景、視窗失焦、設 `hidden` 都會放開；遊戲開自己的選單時叫 `pad.release()`。
- 踏板左右都可以；上下疊著放時不能滑著換。鍵盤照舊用 `drive` 的 `getDriveInput`。
- 範例 `demo/drivepad.html`。

## 大地圖

```js
const view = Partmoor.createMapView(canvas, { x, y, size, least: long => long / 9, most: long => long / 0.6, draw(context, view) {
  context.save(); view.over(context); drawGround(context); context.restore();      // 存成地圖單位的形狀
  drawMark(context, ...view.place(shop.x, shop.y));                                // 大小不跟著縮放的標記，用畫布上的點
}, tap: ({ x, y }) => pick(x, y) });
view.ask();        // 地圖上有東西變了（人走了、圖磚到了）：下一格重畫一次
```

- `x`、`y`、`size` 的單位由遊戲定（圖磚、公尺），`size` 是一單位幾個像素；`least`、`most` 可以寫成「看畫布長邊多長」的函式，直拿橫拿就一樣寬。
- 沒人動、沒叫 `ask()` 就不畫。關掉地圖時叫 `stop()`。
- 手指按著抖 8 像素以內不算拖；拖過再放開不算點。
- 範例 `demo/mapview.html`（假的小鎮，點一下用 `route` 帶路）。

## 按鈕版面表和鎖定奔跑

```js
const table = {                                   // 按鈕有哪些、擺哪裡由遊戲給
  fire: { x: .885, y: .74, size: .2, min: 64, max: 104 },                       // 中心（寬高的幾分之幾）、高（畫面高的幾分之幾）和上下限 px
  near: { x: .815, y: .74, size: .16, min: 56, max: 72, wide: .15, anchor: 'right' },   // 長條字：x 是右緣，往左長
};
const boxes = Partmoor.layoutBoxes(table, safeWidth, safeHeight, { left: safeLeft, top: safeTop });   // 安全區（瀏海、橫條以內）由遊戲量
for (const [name, b] of Object.entries(boxes)) Object.assign(els[name].style, { position: 'fixed', left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
Partmoor.findOverlaps(boxes, { gap: 4, groups: [['fire', 'near']] });   // [[名字, 名字]]；groups：會同時出現的幾顆
Partmoor.findOutside(boxes, innerWidth, innerHeight);                   // 超出畫面的名字
const near = Partmoor.pickBeside(canDoNow, ['開門', '撿', '上車']);       // 射擊鍵旁放哪個；其餘由遊戲收起來

const run = Partmoor.createRunLock(input, { radius: 50, onChange(locked, armed) { hint.hidden = !armed; } });
const { x, y, amount } = run.move;                // 每格讀它，取代 input.move
```

- 版面由遊戲決定直拿、橫拿各用哪張表；換版面就重算一次。`spots` 不畫、不接手指（用 `press`）。
- 鎖定奔跑：拇指從落點往前推超過 `radius × far`（預設 2.1）、左右偏不超過往前量的 `aside`（0.5）時放開就鎖住，直直往前；轉向照舊拖另一邊。這三個數字由遊戲給。
- 解除：搖桿上再放一指、按走路鍵、`input.enabled = false`（開選單）、切到背景或視窗失焦、`run.release()`（上車、倒地時遊戲自己叫）。滑鼠不會鎖。
- `radius` 要跟 `createInput` 的 `radiusPx` 一樣；`zone` 預設是 `input` 自己的 `.pm-stick`，自己做搖桿的傳那個元素。
- 範例 `demo/spots.html`。

## 用現成還是自己寫（2026-12）

- **直拿也畫成橫的：自己寫。** [pleaserotate.js](https://github.com/arscan/pleaserotate.js) 之類只叫玩家轉手機；用 CSS 旋轉的做法不換算手指座標和元素的框。從屍戰鬼島搬來（MIT，見 NOTICE）。

- **搖桿：用 nipplejs。** MIT、還在維護、不綁框架。它不管手機邊緣返回、切背景放開、滑鼠穿透，由 `input` 補。
- **點一下、直拿橫拿：自己寫。** 手勢套件會跟 nipplejs 搶同一隻手指，這裡只要分出點和滑，十幾行就夠。直橫用瀏覽器內建的 `matchMedia` 和 `resize`。
- **固定幀數、開場紀錄：自己寫。** 各幾十行。three.js 和瀏覽器都沒有鎖幀的開關；線上錯誤服務（Sentry 之類）收不到「頁面被手機強制關掉」，因為那一刻沒有任何程式在跑。

- **開車面板：自己寫。** 搖桿套件（nipplejs）只管一支搖桿，沒有踏板、滑著換踏板和煞停後倒車；從鐵皮末日搬來（MIT）。
- **按鈕版面表、鎖定奔跑：自己寫。** 現成的虛擬手把套件（nipplejs 之類）只管搖桿，固定版型的套件綁框架或自帶外觀；這裡只是幾個算式和幾個指標事件，從鐵皮末日搬來（MIT）。
- **首頁模式清單：自己寫。** 現成的多綁框架或整套主題；要的只是一排按鈕、上下鍵和捲動。不併進 `menu`：那是蓋在遊戲上的暫停選單，版面和開關行為都不同。
- **選單：自己寫。** 現成的多是某個框架的元件，或只管彈窗；分段切換、鍵帽、手機橫拿的兩欄、接暫停和操作都還是要自己做。版型參考 abyssal-garden（MIT，見 NOTICE）。

## 附近能做什麼（`interact`）

```js
// offers：現在伸手範圍內的事，每個至少有 x、z；其他欄位（提示字、要做什麼）是遊戲的
const offer = Partmoor.pickInteraction(offers, { x, z, yaw });   // 沒有就是 null
prompt.textContent = offer ? offer.label : '';
// 按動作鍵：offer?.run()
```

`yaw` 是 0 朝 +x、往 +z 變大；遊戲的角度不是這樣，就傳 `Math.atan2(前方z, 前方x)`。
只算數字，電腦、手機直拿橫拿都一樣；提示畫在哪、用哪顆按鈕由遊戲做。

用現成還是自己寫：自己寫。只是比角度的十幾行，沒有值得引入的函式庫。

## 已經踩過的坑

- 踏板滑著換只比左右：煞車放右邊或兩塊上下疊，一動手指就變煞車（`drivepad` 照兩塊的位置判斷）。
- 面板放開後手指還按著，一動方向又回來：放開時連手指一起忘掉，要重新按（`drivepad`）。

- 觸控螢幕的電腦點一下就換版面，手指下的按鈕會跑掉：三欄只看一開始是不是手指裝置（`menu`）。
- 有的遊戲在直拿的手機上把整頁轉成橫的，照視窗寬高排的版面（media query）會排錯：選單照自己的大小排（`menu`）。
- 選單開著時按鍵還傳到遊戲：在最外面攔下來，但選單裡的輸入框要照常打字（`menu`）。

- 手機鎖 30 格以後，自動畫質以為手機很慢，一路降到最低：照真正花的時間換算成沒鎖時的格數再給 `quality`（`pace` 的 `ticks`）。
- 鎖 60 反過來要用「離上一格夠久才跑」：90 Hz 上對節拍算會變成一格、兩格交錯（`take` 的第三個參數 `{ minGapMs }`）。
- 鎖幀用「離上一格夠久才跑」會越跑越慢（60 Hz 上變成 20 或忽快忽慢）：要對著節拍算，差 4 毫秒內都算準時（`pace`）。
- 手指從左邊緣開始滑，手機會當成返回：離邊緣 20 px 內不收。
- 切到背景或開選單時手指、按鍵還按著，回來角色自己走：一律放開。
- 長按按鈕跳出「全選」，按壓還被系統中斷：擋掉選字和長按選單。被系統中斷的按壓標成 `cancelled`，不要當成放開射擊。
- 轉向後有些手機先回報舊的大小：`screen` 過一下再看一次，真的變了才通知。
- 直拿時跳出鍵盤，剩下的畫面變成寬的，被當成橫拿：正在打字而且寬度沒變，就不算轉向。
- 觸控筆電說自己是滑鼠：第一次用手指碰到畫面就改成手機的操作。
- 直拿橫拿用同一個上下視角，直拿像從鑰匙孔看出去：照左右寬度算，再夾在上下限之間。
- 點一下只在右半邊有用，因為左半邊被搖桿收走：在搖桿之前先看。一隻手指走路時，另一隻點也要算；兩隻拇指輪流快點，每一下都算。
- 動作按鈕在小螢幕上蓋住三行字幕或儀表：量到重疊就往上移。字幕淡出時不動，免得按鈕在拇指下跳來跳去。
- 斜走比直走快；在名字欄打字，角色跟著走。
- 切回分頁那一格時間超長，角色瞬移：每格時間設上限。
- 120 Hz 手機跑得比較快、跳得比較高：`loop` 每步時間固定。
- 在步驟裡重新開始一局，變成兩個主迴圈一起跑：`loop` 只認最後一次 `start`。
- 手指剛拖完畫面馬上點按鈕，`click` 有時不會來（模擬觸控的 Chrome 抓到的）：遊戲按鈕用 `press`，按下就動作（`demo/ragdoll.html`）。
- 換背景時舊圖先收掉，或把底下那張搬到上面重新淡入，快速連換會透出黑底：每次疊一張新的上去，全出來了才收下面的（`homepage`）。
- 清單換列時用 `scrollIntoView` 會連遊戲的整頁一起捲：只改清單自己的 `scrollTop`（`modelist`）。
- 畫面轉 90 度畫時（`data-pm-turned`），系統邊緣手勢仍從網頁左右緣開始，也就是畫面上下緣：`input` 的死區跟著換邊。
- 畫面轉 90 度畫時，`env()` 和 `vw` 仍照直的網頁算，瀏海內距用錯邊：`buttons`、`menu` 改讀帶退路的 `--pm-` 變數。
- 轉向前掛好的 `resize` 監聽比 `sideways` 早叫，聽到的是還沒轉的大小（`window` 上照掛的先後叫，`capture` 不會插隊）：有轉向變化時零件自己再發一次（`sideways`）。
- 手指按著時換邊，座標整個翻過去，視角亂跳、搖桿卡住：換之前對按著的手指發 `pointercancel`（`sideways`）。
- 快滑的慣性還在跑時遊戲改了捲動位置，被慣性蓋回去：位置被別人動過就停（`sideways`）。
- 兩份 partmoor 各裝一次轉橫，座標換兩次：整頁只認第一個（`sideways`）。
- 打包時換 `env()` 的工具把零件設變數的那行也換掉，變數指到自己：`sideways` 的 `env()` 字串不寫成整串。
- `matchMedia` 每叫一次就多記一個監聽，永遠不放：有人聽 `change` 才記（`sideways`）。
- 鍵盤捲動時，停著不動的滑鼠底下換了一列，選中被搶回去：只認滑鼠真的移動（`pointermove`），不用 `pointerenter`（`modelist`）。
- 資料一更新就重做按鈕，正在按的那下會不見：按鈕照 `id` 沿用（`modelist`）。
- 清單分組後，收合把亮著的那列藏掉，Enter 會進到看不見的項目：收合時改亮組名；組全空時連組名一起藏（`modelist`）。
- 遊戲放進標題格子的招牌用 `height:100%` 卻比格子高：中間那層沒有高度，`title` 裡的格子要撐滿（`homepage`）。
- 鎖定奔跑聽手指要聽在 `window` 的 capture：`input` 的搖桿區會把第二指攔掉，掛在元素上收不到（`spots`）。
- 測試用固定毫秒等畫面，CI 慢時讀到上一格的搖桿值就紅：等兩格，`move` 直接讀 `run.move`（`spots`，`test/spots.mjs` 有一段故意放慢畫格）。
