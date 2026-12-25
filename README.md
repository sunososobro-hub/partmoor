# partmoor

Small shared parts for browser games: screen shape, controls, buttons, loading screen, online settings, outdoor and indoor lighting, models from the shared library, pause, automatic picture quality, anonymous play counts. No framework. Code comments are in English; this page is in Traditional Chinese.

網頁遊戲共用零件。每款遊戲都要、又跟玩法無關的東西放這裡，修一次，大家都用到。遊戲只拿自己要的那幾個檔。

| 零件 | 做什麼 | 底子 |
|---|---|---|
| `screen` | 分得出電腦、手機直拿、手機橫拿，轉向時通知遊戲；算出適合這個形狀的視角 | 自己寫 |
| `input` | 手機搖桿和拖曳轉頭、滑鼠鎖定、鍵盤，合成一個 `move`；分得出點一下和滑動，點在搖桿區也算 | [nipplejs](https://github.com/yoannmoinet/nipplejs) 加一層 |
| `buttons` | 長按不會變成選字、按住／拖曳／放開、按鈕位置大小透明度；動作按鈕放在右手拇指的位置，避開瀏海、字幕和儀表 | 自己寫 |
| `loading` | 載入畫面：照真的進度走，載不到就出現重新整理 | 自己寫 |
| `config` | 讀線上設定檔，只收列出來的數字，超出範圍夾回 | 自己寫 |
| `light` | 戶外打光：時辰（日月星、天空、霧、曝光）、電影色調、分層薄霧、跟著鏡頭的清楚影子、亮度倍率 | 自己寫，給 three.js |
| `models` | 從 R2 抓 meshmoor 的模型：版本由 meshmoor 決定，換模型不用改遊戲；抓不到就留著原本的方塊 | three.js 的 GLTFLoader 加一層 |
| `batch` | 幾百面牆、幾百張椅子一次畫完；每一個可以有自己的亮度，之後還能單獨晃動或藏起來 | three.js 的 InstancedMesh 加一層 |
| `crowd` | 很多個會走會跑的人：每人自己的骨架和節奏，換裝或變殭屍不跳動，遠的自動換簡單模型、少算動作 | three.js 的 AnimationMixer 加一層 |
| `indoor` | 室內燈光開場先算好、乘進零件，不用即時燈；給金屬和大理石一個能反光的房間 | 自己寫 |
| `pause` | 暫停原因、切到背景、聲音跟著停和恢復、時間不暴衝 | 自己寫 |
| `quality` | 太卡自動換輕一點的畫面，順了再換回來 | 自己寫 |
| `stats` + `server/stats.js` | 匿名統計：人數、有玩、玩完、停留、回訪、來源 | 自己寫 |

## 放進遊戲：兩種方式

**一、複製固定版本（預設，最穩）。** 在這裡執行，檔案會複製到遊戲裡，並寫下是哪一版：

```sh
node scripts/vendor.mjs ../my-game/partmoor input buttons loading
```

```html
<script src="partmoor/input.js"></script>
```

之後用全域的 `Partmoor.createInput(...)`。換新版就再跑一次，然後部署遊戲。

**二、線上載入。** 把 `loader.js` 複製到遊戲裡。遊戲開啟時先讀這裡的 `versions.json`，再從 CDN 載入那個版本，換版本不用重新部署。適合不在開場第一刻就要用的零件。

```js
const P = await loadPartmoor('my-game', { parts: ['quality', 'stats'], pin: '<40 碼 commit>', local: './partmoor/' });
```

```sh
node scripts/release.mjs my-game            # 只有這款換到目前的 commit（要先推上 main）
node scripts/release.mjs default            # 沒有自己一行的遊戲全部換
node scripts/release.mjs my-game <commit>   # 換回舊版
node scripts/release.mjs my-game follow     # 改回跟著 default
git commit -am "Release" && git push
```

玩家大約 5 分鐘內拿到，已經開著的頁面要重新整理。

會打包的專案也可以直接 `import` `src/index.js`。所有參數都寫在各檔案開頭。範例：`demo/index.html`（操作）、`demo/phone.html`（直拿橫拿、點一下、動作按鈕）、`demo/light.html`（打光，可以拉時間）。

## 操作、按鈕、載入

```js
const load = Partmoor.createLoading({ title: '我的遊戲', first: 'code', steps: {
  code: { at: .1, next: .5, sec: 5, msg: '載入中…' }, build: { at: .5, next: .95, sec: 8, msg: '佈置場景…' } } });
load.step('build');   // 真的開始那一步時呼叫
load.done();          // 第一個畫面畫出來後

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

## 用真的手指測試

`tools/fingers.mjs` 用 Chrome 送真的觸控，直拿、橫拿各跑一遍，每款遊戲都能用。複製到遊戲：`node scripts/vendor.mjs ../my-game/partmoor screen input buttons fingers`。它只給測試用，網頁不要載入。

```js
import { fingers } from '../partmoor/fingers.mjs';   // 需要 playwright，或設環境變數 PLAYWRIGHT 指到它的資料夾
await fingers({ root: '.', out: process.argv[2], query: '?test', ready: '.go', async play(f) {
  await f.tapOn('.go'); await f.swipe(f.W * .8, f.H * .5, -120);         // 點、滑；f.down / f.move / f.up 可以同時用好幾隻手指
  f.check(await f.get(() => game.started), '開始了');
  await f.clear('#act', ['#caption', '#gauge']);                         // 按鈕在畫面內、在右邊、夠大、沒蓋到東西
  await f.turn(); await f.shot('turned');                                // 玩到一半轉向，拍一張
} });
```

## 線上設定檔

```js
const n = await Partmoor.loadConfig({ files: ['config.json', 'https://raw.githubusercontent.com/me/repo/main/my-game.json'],
  section: isPhone ? 'mobile' : 'desktop', limits: { fog: [0, 2], buttonRight: [0, 120] } });   // 後面的檔案蓋過前面的
Partmoor.placeButtons({ right: n.buttonRight });
```

## 打光

```js
Partmoor.filmColor(THREE, renderer); Partmoor.layeredHaze(THREE); Partmoor.softShadowEdge(THREE);   // 開場叫一次，要在第一個材質之前
const day = Partmoor.createDaylight(THREE, { renderer, scene, sun, hemi });
const shadow = Partmoor.followShadow(THREE, { sun, camera, radius: 110 });
skyDome.material = day.sky;            // 套在鏡頭外的大球上

// 每格
const el = Partmoor.sunDirection(hour, dir, { latitude: 25, declination: -16 });
day.apply(el, dir); shadow(); Partmoor.scaleLight({ renderer, sun, hemi }, { exposure: 1.1 });
```

各時辰的顏色在 `DAY_KEYS`，遊戲可以用 `keys` 換成自己的一套。在 three.js r128 上測過。

## 模型、批次、室內燈光

```js
const store = Partmoor.createModelStore(THREE, { game: 'my-game', folder: 'styles/modern-realistic/' });
const lamps = Partmoor.createLampLight({ ambient: level => [.4, .34, .25] });
lamps.add({ x: 3, z: 5, room: 'bar', color: [1.1, .8, .45] });
scene.environment = Partmoor.roomReflection(THREE, renderer);

const batch = Partmoor.createBatch(THREE, { light: i => lamps.at(i.x, i.z, 0, i.room) });
const id = batch.add('round_table', { parent: floor1, x: 4, z: 5, room: 'bar' });
batch.build('round_table', [{ geometry: box, material: plain }]);        // 先用方塊頂著，馬上能玩

await store.open();                                                      // 抓不到會 reject：不用處理，方塊還在
await Partmoor.runJobs(batch.names().map(n => async () => batch.build(n, store.parts(await store.load(n)))));
batch.set(id, { tilt: .03 });                                            // 晃一下；{ hidden: true } 藏起來
```

會動的人：

```js
const crowd = Partmoor.createCrowd(THREE, { clips: (await store.load('people_clips')).animations, distances: [7, 18] });
const day = crowd.look([await store.load('guest_1'), await store.load('guest_1_mid'), await store.load('guest_1_far')]), a = crowd.actor(day);
scene.add(a.object); a.play('Walk', { speed: 1.1 });     // 每一幀：a.tint(...lamps.at(x, z)); a.update(dt, distance)
a.play('Turn', { at: 1.2 });                              // 倒地、爬起來這種由遊戲計時的動作，直接指定秒數
```

遊戲要自己載入 three.js 和 `GLTFLoader`。在 meshmoor 的 `games/<遊戲>/version.json` 決定用哪一版。在 three.js r128 上測過。

## 統計

```js
const stats = Partmoor.createStats({ game: 'my-game' });
stats.event('start'); stats.event('end', 'win'); stats.playing(true);
```

後端跑在遊戲自己的 Cloudflare 上，**第一次要部署，之後改後端也要**。

1. 複製 `server/stats.js` 到遊戲的 `functions/_lib/partmoor-stats.js`。
2. 建一個 D1 資料庫，綁定名稱 `DB`。資料表會自己建，多款遊戲可以共用同一個。
3. 設加密環境變數 `STATS_TOKEN`。
4. 加兩個檔：

```js
// functions/api/ev.js
import { collect } from '../_lib/partmoor-stats.js';
export const onRequestPost = ({ request, env }) => collect(request, env.DB, { games: ['my-game'], events: ['start', 'end'] });

// functions/api/stats.js
import { report } from '../_lib/partmoor-stats.js';
export const onRequestGet = ({ request, env }) => report(request, env.DB, env.STATS_TOKEN);
```

不收 IP、姓名、瀏覽器特徵，也不用 cookie；國家只留 Cloudflare 給的兩碼代號。自己測試時網址加 `?nostats=1`，那台裝置就不再計入，`?nostats=0` 恢復。

## 用現成還是自己寫（2026-12）

- **搖桿：用 nipplejs。** MIT、還在維護、不綁框架。它不管手機邊緣返回、切背景放開、滑鼠穿透，由 `input` 補。
- **點一下、直拿橫拿：自己寫。** 手勢套件會跟 nipplejs 搶同一隻手指，這裡只要分出點和滑，十幾行就夠。直橫用瀏覽器內建的 `matchMedia` 和 `resize`。
- **手指測試：用 [Playwright](https://playwright.dev) 送觸控**，這裡只補多指、滑動和按鈕位置的檢查。不包進來，要自己裝。
- **統計：自己寫。** Cloudflare Web Analytics 免費，但還不支援自訂事件，看不到「有沒有開打、玩完沒」。只想看瀏覽量的話用它就好。
- **模型和批次：用 three.js 內建的**（GLTFLoader、InstancedMesh），這裡只補「版本從哪來、抓不到怎麼辦、先方塊後模型」。
- **自動畫質：自己寫。** drei 的 PerformanceMonitor 做法接近，但要 React。detect-gpu 是用顯示卡型號猜起點，不會隨發燙調整。

## 已經踩過的坑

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
- 設定檔打錯一個字整個遊戲壞掉：只收名單上的數字，錯的那一項忽略，用前一層的值。
- 載入畫面卡住不動，玩家以為當掉：兩步之間用 CSS 慢慢前進，主程式忙的時候也會動。
- 陰影蓋整張地圖會糊成一團，跟著鏡頭走又會閃：只平移、對齊陰影格，邊界漸淡。
- 亮度倍率每格一直乘上去，畫面越來越亮：要在遊戲設完當格的燈光之後才乘。
- iPhone 回到前景後，聲音只能在點擊當下恢復；來電時狀態是 `interrupted`，不是 `suspended`。
- 批次畫的東西轉個頭整批消失：three.js 只拿第一個的位置判斷在不在鏡頭裡，要關掉這個判斷。
- 模型庫搬了資料夾，遊戲就找不到模型：用檔名找，不要寫死路徑。
- 切回分頁那一格時間超長，角色瞬移：每格時間設上限。
- 切背景被誤判成裝置太慢，畫質一路掉。
- 畫質記住就永遠回不去：只記 12 小時。
- 在卡與不卡之間來回跳：升回去又變慢，下次等待加倍。
- iPhone 低耗電模式鎖 30 fps，降畫質也沒用：認出來就還原。
- 統計每個事件寫一列會吃光免費額度：30 秒一包，按天加總。
- 陌生人亂送事件名稱灌爆資料表：只收名單上的，標籤種類有上限。
- 查統計的金鑰放在網址會留在紀錄裡：只收標頭。
- 骨架模型直接 `clone()`，每個人都掛在第一個人的骨頭上，一起動：`crowd` 會替每個人重接骨架。
- 人躺下時包圍球還停在站姿，走近就整個人消失：`crowd` 把包圍球放大到躺著也算在內。

### 3D 遊戲在手機上會頓（2026-12 真機紀錄抓到的）

這幾條還沒有對應的零件，寫遊戲時自己守。數字是一款 three.js r128、上千人的戰場遊戲量到的。

- **改一小塊，只算一小塊。** 地形只動一點，卻整片重算法線再整片上傳，每次頓 76～109 ms。只重算動過的頂點和旁邊的三角形，上傳用 `updateRange`。
- **會在中途出場的東西，開場先熱身。** 模型載好了，材質和貼圖仍要等第一次畫出來才編譯、上傳，中途一次頓 140～209 ms。開場就載好，一幀一個零件縮到看不見畫一次；換畫質會換一套著色器，要再熱身一次。
- **看不到的不要算。** 先判斷在不在鏡頭裡，再算姿勢、避讓、矩陣；電腦模擬裡這段少了約六成。判定範圍放寬一點，免得快速轉頭時缺人。有影子的話，鏡頭外的也可能要畫。
- **介面的值沒變就不要寫。** 每格寫 DOM、每格讀 `innerWidth`，都會逼瀏覽器重新排版。視窗大小等 `resize` 時再讀。
- **先量再改。** 每格分段計時（模擬、擺放、繪圖），記下最慢的幾格和當時新編譯的材質數，讓玩家能一鍵複製出來。電腦上常常看不出手機的頓。

## 授權

Apache-2.0，見 `LICENSE`。內含的 nipplejs 為 MIT，見 `vendor/nipplejs.LICENSE`。
