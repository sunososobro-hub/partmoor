# 畫質、預熱、載入（`src/perf/`）

零件：`quality` `resolution` `budget` `warmup` `timing` `stream` `pictures` `sendless` `keepshaders` `loading` `models` `assets` `enter` `behind` `darklights`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 載入

```js
const load = Partmoor.createLoading({ title: '我的遊戲', first: 'code', steps: {
  code: { at: .1, next: .5, sec: 5, msg: '載入中…' }, build: { at: .5, next: .95, sec: 8, msg: '佈置場景…' } } });
load.step('build');   // 真的開始那一步時呼叫
load.done();          // 第一個畫面畫出來後
```

## 首頁到進場（`enter`）

三個函式，可以只用一個。長相是遊戲的：遮罩用 `loading`，或任何蓋滿畫面的元素。

```js
// 1. 幾樣東西各自回報，照比重合成一個 0 到 1；全部到齊才會是 1
const progress = Partmoor.createProgress({ pictures: 3, engine: 3, people: 4 });
progress.report('people', .5); progress.report('engine');          // 不給數字就是好了
const stop = progress.listen(k => { homeBar.style.width = k * 100 + '%'; });   // progress.waiting：還缺哪幾樣

// 2. 按了開始：蓋住，場景好了才收
const steps = { now: { at: 0, next: .15, sec: 3, msg: '準備中…' } }, load = Partmoor.createLoading({ title: '我的遊戲', steps, first: 'now' });
const cover = Partmoor.createEnterCover({
  element: load.element,
  share: () => progress.value * .5 + tilesAround() * .5,            // 每次都重問；可以退回去，退了就重新等
  idle: () => !building,                                            // 還在蓋就是慢，不是卡住
  settleMs: 1200, stuckMs: 30000, mostMs: 180000,                   // 連續好多久才收、多久沒進展就放行、最久蓋多久
  onShare(k) { steps.now = { at: k, next: Math.min(k + .15, .99), sec: 3, msg: '蓋房子、鋪路…' }; load.step('now'); },
  onLift({ why, seconds }) { load.done(); stats.event('enter-' + why); },   // why：ready、stuck、late，或 lift() 給的字
});
if (cover.covered) return;                                          // 遊戲的規則、手把先不動

// 3. 下次開啟做什麼：只用一次
const next = Partmoor.createNextStart('my-game-next');
next.set({ mode: 'race' }); location.reload();                      // 回 false：這個瀏覽器存不了，下次會是首頁
const asked = next.take();                                          // 開頁時叫一次；null 就照平常顯示首頁
```

- 每按一次開始就做一個新的 `createEnterCover`。它自己每 0.1 秒看一次，遊戲的主迴圈停了也會放行；想每格看就叫 `cover.update()`。
- 蓋著時擋住按鍵、滑鼠、手指、滾輪；遮罩裡自己的按鈕照常能按。按鍵放開、蓋上去之前就按著的手指放開，遊戲聽得到。
- 擋在 `window` 的最前面。遊戲若更早就用 `capture` 聽 `window`，或讀手把，要自己看 `cover.covered`。
- 網址本身會直接進遊戲的（帶地點的連結），`null` 分不出「要回首頁」和「沒有要求」：存一個字，例如 `next.set('home')`。存不了時（`set` 回 `false`）改用不帶地點的網址重開。

操作範例：`demo/enter.html`。

## 開場熱身、效能紀錄

```js
const warmup = Partmoor.createWarmup(THREE, { renderer, scene, camera });
await warmup.run({ onProgress: k => {} }); load.done();   // 東西都放進場景後、載入畫面收掉前；藏著的、很遠的也會準備好

const timing = Partmoor.createTiming({ title: '我的遊戲', renderer, label: () => level });
timing.frame(ms); timing.part('模擬', () => step(dt));     // 每格第一行叫 frame；暫停時叫 timing.frame(null)
copyButton.onclick = () => Partmoor.copyText(timing.text());   // 玩家貼給你，看得出是程式慢、還是中途才做材質
```

走路中途才到的東西（新的一塊地圖、剛下載的模型），放進場景前先準備好：

```js
await warmup.prepare(tile); scene.add(tile);              // 一次一個，照順序；warmup.busy 看還有沒有
```

用 `WebGPURenderer`（r188 以上）時，著色器在旁邊編，不擋遊戲，可以邊玩邊熱身；這時給 `shadows: false`，不然影子會閃一下。畫面先畫進一張圖再加效果的（`outdoor` 的 `finish`），給 `target: () => 那張圖`，不然編好的對不上。

來不及先準備、一到就要看到的（第一塊地圖：地、路、房子、圍牆），不要等熱身，讓它們分幾格出現：

```js
await renderer.init();
Partmoor.spreadShaders(renderer);        // 要比其他會換掉「怎麼畫一個 mesh」的程式先叫；{ ms: 8 } 一格花超過這麼久，其他新的留到下一格
Partmoor.keepShaders(renderer);
```

每格第一件新的一定畫，所以不會比原本晚多少。蓋滿畫面的、影子圖、render bundle 照舊當場畫。整個場景只畫一次就留著用的圖，要先 `warmup.prepare`，不然會少東西。

中途改了畫質、影子或燈的數量，材質要重做：`warmup.reset()` 再 `run()` 一次。操作範例：`demo/basics.html`。

## 分頁在背景時放掉貼圖（`behind`）

切到別的分頁，畫面停了，貼圖還全部占在顯示卡上；同一個瀏覽器的分頁共用一個 GPU 程序，開三份就是三倍（一款遊戲每份約 0.5 GB）。

```js
await renderer.init();
const behind = Partmoor.createBehind({
  renderer: () => isReady ? renderer : null,
  targets: () => [townTarget],             // 每格都重畫的離屏圖，選配
  keep: texture => texture === footprints, // 送上去之後在顯示卡上被改過的，不能放
  onBack: seconds => { redrawShadows(); }, // 回來後第一格之前；放掉的離屏圖不是每格畫的，在這裡排重畫
});
```

- 在背景滿 `afterMs`（30 秒）才放，短暫切換什麼都不做。切回來第一格 three.js 自己再送一次：那一格會慢，畫面停在離開時那一張，不會閃，也不重載；連線、進度都不動。
- 只放網頁自己手上還有整份的：有 `image.data` 的、沒關掉的 `ImageBitmap`、`<img>`、畫布、壓縮貼圖。離屏圖、深度、關掉的圖不碰。網頁手上那份（JS 記憶體）還在，那是馬上能回來的代價。
- 馬上放一次：`Partmoor.freePictures(renderer)`，回傳放了哪些；three.js 內部對不上回 `null`，什麼都沒動。
- 手機切到別的 App，網頁常常整個停住，計時器不會跑：那時由系統自己收，這個零件幫不上。

## 沒亮的燈不算（`darklights`）

three.js 把場景裡每一盞燈都寫進每個著色器。天黑要亮的路燈、手電筒不能白天拿掉（燈數一變，全部著色器重編，當場卡住），所以白天亮度是 0 地留著，每個畫素、每一層樹葉照樣全部算完再乘 0。

```js
Partmoor.skipDarkLights(TSL, [THREE.PointLight, THREE.SpotLight]);   // 一次，第一支著色器之前。回傳換了幾種
```

- 燈的顏色乘亮度是 0，或這個畫素在 `distance` 之外（那裡本來就是 0），就跳過那一盞。畫面一個數字都不差，開燈不重編。
- 所有材質都適用，自己寫光照模型的也是。有影子的、有投影圖（`map`）的燈照舊全部算；`distance` 是 0 的（照到無限遠），亮著就照舊。
- 省多少看有幾盞、一個畫素疊幾層：一款遊戲 8 盞燈，山路上白天每個畫素跑的運算少一半左右（在著色器裡數的，未在真顯卡實測）。
- **軟體繪圖量不出來**：SwiftShader 沒進去的分支也照跑。要看真的顯示卡，或數著色器實際走了多少。
- three.js 換版後對不上（`Light.registerNode` 是 r187 起的）回傳 0，什麼都不動。

## 一格做不完的工作

```js
const budget = Partmoor.createBudget({ ms: 4 });                 // 每格最多 4 毫秒，至少做一步
budget.add(function* () { buildWalls(tile); yield; buildRoofs(tile); }, { order: distance, key: tile.id });   // 每個 yield 是可以停的地方
budget.run();                                                    // 每格叫一次；載入畫面還在時 budget.run(Infinity)
budget.drop(tile.id);                                            // 走遠了，不用做了
```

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

遊戲要自己載入 three.js 和 `GLTFLoader`。拉絲不鏽鋼和地板的倒影（`WebGPURenderer`）在 [sky.md](sky.md#室內金屬和地板的倒影indoorwebgpu)。在 meshmoor 的 `games/<遊戲>/version.json` 決定用哪一版。在 three.js r128 上測過。

## 有餘裕就畫細一點（`resolution`）

手機鎖 30 或 60 格時，`quality` 看的是「這格有沒有準時、工作量遠不遠低於一格」，門檻很高：60 格時一格超過約 9 毫秒就永遠不升。`resolution` 只管解析度：顯示卡裝得下就一步一步加，晚到或顯示卡太滿先退。其他畫質項目照 `quality`。

```js
const sharp = Partmoor.createResolution({ base: level.pixels, max: .85, blindMax: .75 });
sharp.setBase(level.pixels);                        // 畫質換級時
if (sharp.tick(now, { gap, beat, code, card, skip: building })) resize();   // 每畫一格
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * sharp.pixels);
```

- `card` 是顯示卡一格花幾毫秒，瀏覽器不肯說就給 `null`：只能靠「加了之後有沒有晚到」判斷，上限改用 `blindMax`，失敗 `tries` 次就不再試。
- 跟 `quality` 一起用時：給 `quality` 的 `load` 要把顯示卡時間換算回沒加之前的解析度（乘 `(base / pixels) ** 2`），不然多畫的像素會讓它不升級；`resolution` 回 `-1` 或 `1` 時叫一次 `quality.resumeAuto()`（手動畫質就不用這個零件），讓它重新安定，不要在試探那幾秒降級。
- 參數和預設值見 `RESOLUTION_DEFAULTS`。

## 用現成還是自己寫（2026-12）

- **不重送資料、留住著色器：自己寫。** three.js 沒有開關可以關掉這兩件事，只能包它內部的函式（r188 看過）；內部變了就原樣照跑。
- **背景放貼圖：自己寫。** three.js 的 `dispose()` 只管一張，沒有「全部先拿掉、之後自己回來」；瀏覽器也不會替背景分頁放顯示記憶體。
- **首頁到進場：自己寫。** 進度條套件（NProgress 一類）只有一條線，不管比重、不判斷場景好了沒、也不擋按鍵；three.js 的 `LoadingManager` 只數檔案個數。
- **模型和批次：用 three.js 內建的**（GLTFLoader、InstancedMesh），這裡只補「版本從哪來、抓不到怎麼辦、先方塊後模型」。
- **自動畫質：自己寫。** drei 的 PerformanceMonitor 做法接近，但要 React。detect-gpu 是用顯示卡型號猜起點，不會隨發燙調整。
- **有餘裕就加解析度：自己寫。** drei 的 `AdaptiveDpr`、`PerformanceMonitor` 要 React，而且只看每秒幾格；鎖格的手機每秒幾格永遠一樣，看不出還剩多少。
- **熱身：自己寫。** three.js 的 `compile()` 不管藏著的燈和陰影用的材質，也不會上傳貼圖；真的畫一次才保險。
- **效能紀錄：自己寫。** stats.js 只給一個即時數字，看不到「卡的那一下在做什麼」，玩家也不能複製給你。

## 已經踩過的坑

- 台灣連 Cloudflare 免費方案常被接到美國，來回 0.14 秒、每秒約 1 MB：7 MB 的遊戲第一次開要 8 秒，在自己電腦上看不出來。只等小圖就放人進場（`stream`），彼此不相干的下載同時開始，不要一個等一個。測試時要模擬慢網路。
- 載入畫面卡住不動，玩家以為當掉：兩步之間用 CSS 慢慢前進，主程式忙的時候也會動。
- `loading` 的條從現在的位置慢慢追到下一步，`sec` 給 20、40 秒就會一直落後真的進度：常常回報的（`enter`）給 2、3 秒。
- 進場遮罩只蓋住畫面，鍵盤還是進得去；手指按在遮罩上、遮罩收了才放開，那一下會變成按到遊戲：`enter` 擋到那根手指放開為止。反過來，蓋上去之前就按著的要讓遊戲聽到放開，不然會一直走。
- 剛好一格「好了」就收，下一格遊戲又要新的圖磚，玩家看到半成品：要連續好一段時間才收。
- 切到背景十幾秒再回來，遮罩以為卡住就放行：沒人看的時間、一格卡很久的時間不算。
- 「下次直接進遊戲」存不進去時，留著上次的舊紀錄會進錯地方：`enter` 先清再存，刪不掉的一律不照做。
- 模型庫搬了資料夾，遊戲就找不到模型：用檔名找，不要寫死路徑。
- 切背景被誤判成裝置太慢，畫質一路掉。
- 畫質記住就永遠回不去：只記 12 小時。
- 在卡與不卡之間來回跳：升回去又變慢，下次等待加倍。
- iPhone 低耗電模式鎖 30 fps，降畫質也沒用：認出來就還原。
- `sendless` 只送改到的那一段之後，手上留的副本是舊的：要丟掉，不然值改回原樣時不會送，顯示卡停在舊值。
- 貼圖 `dispose()` 了，GPU 程序的記憶體一點都沒少：背景分頁不再送指令，瀏覽器就不會真的釋放。`behind` 放完再送一次空的。
- 陣列貼圖放掉之後只補「改過的那幾層」，其他層是黑的：`behind` 放掉時和回來前都清掉層的紀錄，整張重送。
- 燈的資料 three.js 一個瀏覽器畫格只讀一次：同一格裡改了亮度連畫兩張，第二張還是舊的。拍前後對照時要隔一格（`test/darklights.mjs`）。
- 熱身時把藏著的燈也打開，燈數變了，做好的材質全部不能用：`warmup` 不動燈。
- `WebGPURenderer` 的影子圖，只有畫到「會被影子照到的東西」才會重畫，而且瀏覽器一格只畫一次：`warmup` 熱影子時旁邊放一個接影子的，一格一個。
- `InstancedMesh` 的數量寫在 WebGPU 的著色器裡，熱身時畫 1 個，正式出場又編一次：`warmup` 用滿的數量編。
- `WebGPURenderer` 的 `info.render.calls` 從開頁一直加上去，`info.programs` 沒有：`timing` 改看 `drawCalls` 和 `memory.programs`。
- 第一塊地圖一次帶來五種材質，五支著色器的文字在同一格寫完，慢手機停一秒：`keepshaders` 的 `spreadShaders` 一格只寫幾毫秒，其他排到後面幾格。
- 圖片越慢、一格補越多張，結果更慢：用 `budget` 限時間，不要照經過的時間算張數。
- 最輕的畫面剛好跑 30 格，被當成省電模式，跳回最重的就不動了：`quality` 跳回去後看到更慢，就知道不是限速。
- 用文字做的 worker 沒有自己的網址，相對路徑抓不到東西：`pictures` 先換成完整網址再送過去。
- 鎖 30 或 60 格的手機每格都準時，光看每秒幾格分不出「剛好跑得動」和「很有餘裕」：`resolution` 看顯示卡時間，量不到才靠試。
- 畫面轉 90 度畫時 `vw` 仍照直的網頁算：`loading` 的進度條改讀 `--pm-vw`。

### 3D 遊戲在手機上會頓（2026-12 真機紀錄抓到的）

熱身用 `warmup`，量測用 `timing`；其他幾條還沒有對應的零件，寫遊戲時自己守。數字是一款 three.js r128、上千人的戰場遊戲量到的。

- **改一小塊，只算一小塊。** 地形只動一點，卻整片重算法線再整片上傳，每次頓 76～109 ms。只重算動過的頂點和旁邊的三角形，上傳用 `updateRange`。
- **會在中途出場的東西，開場先熱身。** 模型載好了，材質和貼圖仍要等第一次畫出來才編譯、上傳，中途一次頓 140～209 ms。開場就載好，一幀一個零件縮到看不見畫一次；換畫質會換一套著色器，要再熱身一次。
- **看不到的不要算。** 先判斷在不在鏡頭裡，再算姿勢、避讓、矩陣；電腦模擬裡這段少了約六成。判定範圍放寬一點，免得快速轉頭時缺人。有影子的話，鏡頭外的也可能要畫。
- **介面的值沒變就不要寫。** 每格寫 DOM、每格讀 `innerWidth`，都會逼瀏覽器重新排版。視窗大小等 `resize` 時再讀。
- **先量再改。** 每格分段計時（模擬、擺放、繪圖），記下最慢的幾格和當時新編譯的材質數，讓玩家能一鍵複製出來。電腦上常常看不出手機的頓。
- `scene.backgroundNode` 常駐會讓水上多一次繪製（測試抓到的）：`underwaterview` 只在眼睛在水下時掛上去。

## 素材讀取（`assets`，不綁 three.js）

只管「去哪拿」：回網址清單（最好的在前），或抓回位元組。畫圖引擎、音效、JSON 都能用。要現成的 three.js 模型庫用 `models`。

```js
const assets = Partmoor.createAssets({
  game: 'my-game',                       // games/<遊戲>/version.json 決定版本；測試站加 newest: true
  slots: { lamp: 'styles/…/lamp.glb' },  // 代號 → 素材庫路徑
  copies: { 'styles/…/lamp.glb': './models/lamp.glb' },   // 打包的備份
  shapes: { lamp: { min: [-1, 0, -1], max: [1, 3, 1] } },
  async setup(a) { const c = await (await fetch('config.json')).json(); a.swap(c.models); a.swap(c.sounds, usualSounds); },
});
assets.open();                                          // 早點開始；不叫也行，第一次要檔時會叫
const urls = await assets.urls('lamp', { level: 'far' }); // 遠的簡單版，後面接本體和備份
const data = await assets.load('lamp');                 // ArrayBuffer；read: 解析函式，解析失敗換下一個網址
const { min, max, sockets } = assets.shape('lamp');     // 先等過 open() 再拿
```

- 名字可以是代號，也可以是素材庫路徑（不在 `slots` 裡的都當路徑）。
- 設定檔一行是 `"路徑"` 或 `{ path 或 file, min, max, sockets }`；尺寸和掛點跟著換進來的檔走，素材庫沒有那個檔就退回原本的尺寸。寫回原本路徑是取消換檔。`setup` 裡只換檔，不要等 `urls` / `load`（它們在等 `setup`）。
- `swap(表, 別的代號表)`：音效、貼圖另有代號表時用，之後**用原本的路徑**拿檔，不是用代號。
- `_mid`、`_far`：本體換了就找新模型的同一級，沒有就用新本體；沒有這一級不算缺檔。
- `first: true`：開場第一畫面要的，素材庫超過 `firstMs`（4 秒）沒回就先給備份；沒有備份的照樣等。
- 缺檔每個路徑只報一次（`assets.missing`）；整份清單抓不到只說一次，之後全走備份。`onError(訊息, 錯誤)` 可以接走。
- `assets.known(名字, { level })`：同步版的 `urls`，只看現在已經知道的；不會開始下載、不等。清單還沒到就只有備份。
- `copy: 網址`（`urls`、`load`、`known`）：這一個東西自己的備份，代替 `copies` 裡的。
- `levelCopyFirst: true`：要 `_mid`、`_far` 時，打包的簡單版排在素材庫的本體前面；不給就是本體先。
- `onMissing(路徑)`：接走「素材庫沒有這個檔」，不再走 `onError`。
- `_mid`、`_far` 自己有代號的，只跟自己的代號換，不跟本體。
- `assets.loaded` 是用中的版本，`await assets.latest()` 是現在開新局會拿到的版本。
- 回的是 `o/<雜湊>` 網址：模型裡用相對路徑抓貼圖的（`../tex/`）不能直接丟給載入器，改用 `models`。

### 用現成還是自己寫

清單格式（`v/`、`r/`、`o/`）是自己的素材庫，沒有現成套件會讀；從 tin-apocalypse `ModelLibrary.ts` 搬來。`models` 綁 three.js、抓不到就丟錯，公開行為不能改，所以另做一個。

### 已經踩過的坑

- `assets`：換了模型，遠處還拿舊模型的 `_far`；簡單版要跟著本體走。
- `assets`：用路徑要 `_mid`，換進來的模型沒有那一級，被當成缺檔報錯；沒有這一級不算缺檔。
