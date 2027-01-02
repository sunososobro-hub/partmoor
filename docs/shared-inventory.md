# 共用層盤點與新遊戲最短清單

2026-12-29（#66）。開新遊戲只要看第一段；要接手抽零件看後面。

比對範圍：partmoor `f16a886`、主遊戲 tin-apocalypse `b24131e8`、主遊戲留存的 meshmoor 檔案清單 `3b66aa64`（1548 個檔）。**沒有讀**：meshmoor 倉庫本身和其他遊戲的程式，所以「幾款都重做」只有主遊戲這一份證據。

## 開新遊戲最短清單

**最快：複製範本 [`template/`](../template/README.md)。** 首頁到存檔都接好了，畫面是一個方塊；照它的說明跑一個指令複製零件，再改設定和玩法。下面這張表和範本是同一份清單，對不上 `npm test` 會紅（`test/template.test.js`）：改一邊就要改另一邊。

### 從 partmoor 拿

| 順序 | 要什麼 | 零件 | 不接會怎樣 |
|---|---|---|---|
| 1 | 記下開場走到哪、這台能吃多少 | `startlog` `device` | 手機把頁面關掉時，你不會知道；弱手機載一樣多會撐不住 |
| 2 | 載入畫面 | `loading` | 網路慢時一片黑 |
| 3 | 首頁 | `homepage` `modelist` | 版型、鍵盤和手指選模式都要重做 |
| 4 | 首頁到進場 | `enter` | 場景還沒好就看得到；等待時的亂點會跑進遊戲 |
| 5 | 電腦、直拿、橫拿 | `screen` | 轉向後版面和視角不對 |
| 6 | 操作 | `input` `buttons` | 搖桿、長按、邊緣返回的坑要重踩 |
| 7 | 主迴圈、暫停和選單 | `loop` `pause` `menu` | 120 Hz 手機跑兩倍快；切背景還在跑 |
| 8 | 固定幀數和畫質 | `pace` `quality` | 手機發燙，越玩越卡 |
| 9 | 聲音 | `sound` | iPhone 沒聲音 |
| 10 | 存檔 | `save` | 無痕視窗會出錯 |
| 11 | 有多少人玩 | `stats` 加 `server/stats.js` | 上線後看不到數據 |

有素材檔就加 `assets`（代號對檔案、備援、遠近三級）；3D 遊戲再加 `models`、`warmup`、`light`（`WebGPURenderer` 用 `outdoor`）。其他用到才拿：`board`、`room`、`report`、`share`、`caption`、`dash`、人物和天氣，看 [PARTS.md](../PARTS.md)。

不用範本、要接進現有的遊戲時，自己複製：

```sh
node scripts/vendor.mjs ../my-game/partmoor startlog device loading homepage modelist enter screen input buttons loop pause menu pace quality sound save stats loader
```

一次把要的全部列出來複製，不要今天複製兩個、下個月再複製一個：那樣會混版本。

接線順序（畫面用什麼引擎都一樣；能跑的完整版在 [`template/site/main.js`](../template/site/main.js)）：

```js
const P = Partmoor, log = P.createStartLog('my-game');               // 第一行，載大東西之前
const load = P.createLoading({ title: '我的遊戲', first: 'code', steps: { code: { at: .1, next: .9, sec: 5, msg: '載入中…' } } });
const device = P.createDevice(), save = P.createSave('my-game'), sound = P.createSound();
const stats = P.createStats({ game: 'my-game' }), next = P.createNextStart('my-game-next');
const pause = P.createPause({ audio: () => sound.context, onChange(on, why) { stats.playing(!on); if (on && playing && why.includes('hidden')) menu.open(); } });
const screen = P.createScreen({ onChange() { layout(); } });
const input = P.createInput(canvas, { onLook(dx, dy) { look(dx, dy); }, onUnlock() { menu.open(); } });
const menu = P.createMenu({ title: '暫停', pause, input, onClose() { pause.resume(); } });   // resume：連「切到背景」那個原因一起清掉
P.guardTouch([pauseButton]); P.press(pauseButton, { up() { menu.open(); } });
const pace = P.createPace(), quality = P.createQuality({ start: log.safe ? 2 : device.level, apply(level) { setPicture(level); } });
const loop = P.createLoop({ paused: () => pause.paused, drawPaused: true, update(dt) { step(dt, input.move); log.play(dt); }, draw(dt, part) { render(part); } });

function frame(ms) {
  requestAnimationFrame(frame);
  if (!pace.take(ms, P.pickRate([[pause.paused, 10]], screen.touch ? 30 : null))) return;   // 電腦在玩的時候給 null：照螢幕
  for (let n = pace.ticks(myLoad); n > 0; n--) quality.tick(ms);     // myLoad：{ code, card } 每格花幾毫秒，card 不知道給 null
  loop.frame(ms);
}
pause.add('home'); input.enabled = false; load.done(); log.reach('首頁'); requestAnimationFrame(frame);
const home = P.createHomePage({ list: P.createModeList, layout: { title: '我的遊戲', modes: [{ id: 'play', label: '開始' }] }, actions: { play: enter } });
if (next.take()) enter();                                            // 上次按了「重新開始」

function enter() {                                                   // 在點的那一下裡面叫
  sound.start(); home.element.hidden = true; pause.add('enter'); pause.remove('home'); pause.remove('hidden');
  const progress = P.createProgress({ pictures: 3, people: 4 }), cover = P.createLoading({ title: '進場中', first: 'now', steps: { now: { at: 0, next: .9, sec: 5, msg: '準備中…' } } });
  P.createEnterCover({ element: cover.element, share: () => progress.value, onLift() {
    cover.done(); playing = input.enabled = true; log.reach('遊戲中'); stats.event('start');
    pause.remove('enter'); if (pause.paused) menu.open();            // 進場時切走了
  } });
  fetchMine(progress.report);
}
```

### 從 meshmoor 拿

| 要什麼 | 在哪 | 怎麼讀 |
|---|---|---|
| 模型 | `styles/<題材>/<低模或寫實>/` | `models`；大的模型看有沒有 `_mid`、`_far`（遠一點用的簡單版） |
| 人和動作 | `styles/taiwan/realistic/characters/people/` 的 `male.bin`、`female.bin`、`people.webp`；`styles/modern/realistic/characters/` 的 `people_moves.glb`、`people_clips.glb` | `people` 做人、`motion` 讓人動；每款共用同一份動作，不要自己再做走路 |
| 貼圖 | `base/textures/` | `_c` 顏色、`_n` 凹凸、`_orm` 或 `_r` 粗糙；手機用 `_1024` |
| 音效、人聲 | `base/sfx/`、`base/voice/` | `models` 的 `url(路徑)` 交給 `sound` |
| 遊戲自己的一行 | `games/<遊戲>/version.json` | 記住用哪一版素材 |

找東西的指令在 PARTS.md。沒有的先在 meshmoor 做，不要放進遊戲。

### 其他

- 重做檢查：遊戲加 `reuse.yml`（PARTS.md 最下面）。檢查加速和共用流程看 #67。
- 後端：統計、排行榜、回報可以共用同一個 D1，資料表會自己建。

## 兩邊版本怎麼對得上

| | partmoor | meshmoor |
|---|---|---|
| 哪一版 | `versions.json` 裡遊戲那一行（commit） | `games/<遊戲>/version.json`（commit） |
| 線上怎麼讀 | `loader.js` 從 CDN 拿 | `v/<遊戲>/version.json` → `r/<commit>.json` → `o/<檔案代碼>` |
| 抓不到 | 用打包的那份 | `models`：留原本的方塊；主遊戲：用打包的那份 |
| 可以改什麼 | 只新增，舊名字不改 | 換檔內容可以；**路徑有零件或遊戲在用就不改** |

規則：

1. 正式站兩邊都固定版本；測試站才讀最新（`models` 的 `newest: true`）。主遊戲目前素材讀最新、程式固定，換素材快，但素材搬家會直接影響玩家，靠打包備份擋著。
2. 先上素材，再上用到它的零件，最後遊戲換版。退版反過來。
3. 換零件版本時，順便確認它要的素材在那一版 meshmoor 裡：哪個零件要哪些檔列在 [`needs.json`](../needs.json)，用 `scripts/needs-check.mjs` 帶兩個版本號比對（[用法](tools.md#素材清單和檢查)）。

## 重複在做、還沒進共用庫的

順序：1 先做，4 最後。路徑都在 tin-apocalypse。

| 項目 | 現在在哪裡 | 抽出的好處 | 風險 | 順序 | 單 |
|---|---|---|---|---|---|
| 固定幀數 | `src/app/framePace.ts` | 手機不燙；`quality` 不會把鎖 30 當成慢 | 低，純計算 | **已抽** `pace` | #66 |
| 開場失敗紀錄 | `src/app/startRecord.ts` | 手機強制關頁也查得到；連敗自動用輕量畫面 | 低，只寫本機 | **已抽** `startlog` | #66 |
| 素材讀取 | `src/app/world/ModelLibrary.ts` | 換檔、備援、遠近三級不用每款寫；不用 three.js 也能用 | 中，錯了整個畫面沒東西 | **已抽** `assets` | #69 |
| 零件要的素材清單 | `needs.json`、`scripts/needs-check.mjs` | 素材搬家馬上知道 | 低 | **已做**（沒接 CI） | #70 |
| 線上載入整批驗證 | `src/app/partmoorRelease.ts` | 不會半新半舊；混版看得出來 | 中，影響開場 | 1 | #71 |
| 檢查與部署流程 | `.github/workflows/`、`tools/perfgate.mjs` | 新遊戲第一天就有檢查 | 中，會影響合併 | 1 | #67 |
| 手機開車面板 | `src/lib/drivepad/` | 已寫成可搬的樣子 | 低 | 2 | #74 |
| 裝置分級 | `src/app/device.ts` | 開場畫質一開始就對 | 低，數字還在調 | **已抽** `device` | #80 |
| 音效清單 | `src/street/sounds.js`、設定檔 | 同一聲不重複、換檔不改程式 | 低 | 2 | #79 |
| 設定檔與玩家設定 | `src/lib/game/tuning.ts`、`look.ts`、`src/app/settings/` | 調數字不部署；存過的壞值不會弄壞遊戲 | 中，三套要合成一套 | 2 | #73 |
| 回報欄位清理、斷線紀錄 | `src/lib/report/`、`src/app/lossRecord.ts` | 每款都不會漏掉個資 | 中，漏了就是外流 | 2 | #78 |
| 選單與首頁 | `src/app/menu/` | 進度合併、進場遮罩、重新開始 | 中，遊戲還沒接 | **已抽** `enter` | #72 |
| 匿名數據與漏斗 | `src/app/playStats.ts` | 每款看得到在哪一步離開 | 中，統計正在改 | 3 | #77 |
| 排行榜畫面 | `src/app/world/infection/InfectBoard.ts` | 填名字、手機鍵盤的坑只踩一次 | 低 | 3 | #81 |
| 手機射擊按鈕排版 | `src/lib/game/phoneControls.ts` | 按鈕不互相蓋到 | 中，常被玩法單改 | 3 | #75 |
| 新遊戲範本 | `template/`（本庫） | 複製就能開工 | 低 | **已做** | #83 |
| 直拿也畫成橫的 | `src/app/sideways/` | 鎖直向的手機也能玩 | 高，改了瀏覽器內建的座標 | 4 | #76 |
| 招式掛接 | `src/app/world/infection/` | 加一招只加一行 | 高，那邊正要拆 | 4 | #82 |

不用抽：地圖、地形、房屋、殭屍規則（只有那款用）。角色動作已經有 `motion` `actors` `stills` `sit` `wear` `ragdoll`。地面、天光、髒污、鏡頭照 tin-apocalypse #519 的順序走。

## 素材這邊的重複

- **內容完全一樣的檔：24 組、多出 25 個。** 10 組是音效移進 `battle/` 後留下的舊路徑，12 組是貼圖，2 組是店面模型（同一款兩個名字）。整理在 #84；公開過的路徑要先查沒人用才能拿掉。
- **同名不同檔：7 個模型檔名同時出現在兩個資料夾**（石燈籠、龍柱、石獅等）。`models` 的 `load(名字)` 只看檔名，沒給 `folder` 時會拿到清單裡後面那個：一定要給 `folder`。
- **遠近三級不齊：** 509 個模型有 184 個帶 `_mid`、149 個帶 `_far`。沒有的要用本體，讀取的程式要自己接得住。
- **角色：** 路人是「一副網格加資料」生出來的，動作一份大家共用，這是對的做法。同一批人另有殭屍版整個模型，換題材時先看 `wear` 能不能貼上去，不要再加一套。
- **讀取方式有三種：** `models`（three.js）、主遊戲的 `ModelLibrary`（不綁引擎、有備援）、試玩頁自己的音效表。收成一種是 #69、#79。
- **主遊戲打包的備援是 327 個檔。** 新遊戲不用照做：只備開場看得到的那幾個。

## 已抽的

- `pace`（`src/control/pace.js`）：這一格要不要跑、蓋著面板時要不要畫、鎖幀時怎麼餵 `quality`。
- `device`（`src/data/device.js`）：弱手機、中手機、電腦；門檻和每級的起始畫質可改。
- `enter`（`src/perf/load/enter.js`）：幾樣下載合成一個進度、進場遮罩何時收、下次開啟做什麼。
- `startlog`（`src/data/startlog.js`）：上次走到哪、是不是突然斷掉、連敗幾次、要不要用輕量畫面。
- `assets`（`src/perf/load/assets.js`）：代號或路徑回網址清單，換檔、打包備份、遠近三級；不綁 three.js。測試 `test/assets.test.js`、`test/assets.mjs`；遊戲換用另開單。

試玩：`demo/starts.html`。測試：`test/device.test.js`、`test/pace.test.js`、`test/startlog.test.js`、`test/starts.mjs`（電腦、直拿、橫拿，真的把頁面弄掉再開）。主遊戲還沒換用，另開 tin-apocalypse #885。
