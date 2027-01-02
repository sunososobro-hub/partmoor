# 聲音、鏡頭、字幕、儀表（`src/av/`）

零件：`sound` `soundlist` `engine` `radio` `lens` `sight` `caption` `dash` `titlesign` `underwater` `frontcam` `cutout` `portrait` `photo` `phoneturn`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 字幕

```js
const caption = Partmoor.createCaption({ paused: () => pause.paused });
caption.say('跟著我的水痕走。', { who: '前車', key: 'go' });    // 停多久照字數算；同一個 key 只說一次；wait: true 會排隊
Partmoor.placeAction(actButton, { avoid: [caption.element] });
```

## 儀表板

```js
const dash = Partmoor.createDash({ items: [
  { key: 'kills', label: '殺敵', value: () => me.kills },                          // 給函式：update 時自己來問
  { key: 'damage', label: '傷害', value: 0 },                                      // 給數字：之後用 set 改
  { key: 'hp', label: '體力', value: () => me.hp, max: 100, warn: v => v < 30 },   // 有 max 就多一條長條
  { key: 'stars', value: 3, draw(box, v) { box.textContent = '★'.repeat(v); } } ] });   // 這一行完全自己畫
dash.update(ms);                       // 每格叫，裡面自己限速
dash.set({ damage: 340 }); dash.show('hp', false); dash.hidden = true;
dash.place({ x: 64 });                 // 左上角已經有選單鈕，往右讓
```

顏色用 CSS 變數 `--pm-dash-back`、`--pm-dash-text`、`--pm-dash-bar`、`--pm-dash-warn`；要大改就給 `className` 自己寫。範例：`demo/dash.html`。

## 聲音

```js
const sound = Partmoor.createSound(), pause = Partmoor.createPause({ audio: () => sound.context });
startButton.onclick = () => { sound.start(); wind = sound.hum({ frequency: 320, volume: .05 }); };   // 手機一定要在點擊當下叫 start
sound.load({ drum: { files: ['base/sfx/war_drum.mp3'], volume: .9 } }, f => store.url(f));            // store 是上面的模型庫，要先 open()
sound.setEar(camera);                                                  // 每一格
sound.play('drum', { at: { x: 40, y: 2, z: -10 }, pitch: .05 });       // 沒給 at 就是在耳邊
sound.noise({ at, from: 1800, to: 60, seconds: 1.4, volume: 1 });      // 不用檔案：爆炸、腳步、水聲
sound.tone({ from: 90, to: 26, seconds: .8 });                         // 鼓、嗶聲
```

### 音效清單（`soundlist`）

一個代號有哪幾個檔、多大聲、傳多遠，寫成一張表；抓檔和備份交給 `assets`，放的還是 `sound`。兩個都由遊戲傳進來。

```js
const sound = Partmoor.createSound(), assets = Partmoor.createAssets({ game: 'my-game', copies });
const list = Partmoor.createSoundList({ sound, assets, sounds: {
  step_road: { files: [1, 2, 3, 4].map(i => `base/sfx/steps/step_road_${i}.wav`), volume: .14 },
  groan: { files: ['base/sfx/zombie/groan_1.wav', 'base/sfx/zombie/groan_1_low.wav'], volume: .8, near: 9, range: 45, group: 'zombie' },
  door_slam: 'base/sfx/doors/door_slam.wav' } });            // 只有一個檔、什麼都照預設：直接寫路徑
list.swap(config.sounds);                                    // 設定檔換檔或改數字；要在 load 之前
start.onclick = () => { sound.start(); list.load(); };       // 分批：load(['step_road']) 先，其他晚點
sound.play('groan', { at: zombie.position, pitch: .08 });    // 距離照清單；同一版本不連放兩次
```

- 檔案名字是素材庫路徑，或 `assets` 認得的代號（那就能用 `assets.swap` 一次換一個版本）。
- 沒有 `assets` 就給 `urlOf(檔案)`，回一個網址，或好幾個（最好的在前）。都沒給就把名字當網址。
- `swap` 一行可以是 `'路徑'`、`[路徑…]` 或 `{ file 或 files, volume, near, range }`。清單沒有的代號略過；`group` 不從設定檔拿（常是型錄分類，不是音量分組）。
- 抓不到的檔只少那一個版本，記在 `list.missing`、報給 `onError`；整個代號一個都沒到，下次 `load` 會再試。
- `load` 回到齊的代號，要等第一次點擊之後（`sound` 那時才解碼）。代號抓過就不重抓，之後的 `swap` 對它沒有作用。
- `list.names` 是清單的代號，`list.get(代號)` 是它現在的內容（複製一份）。
- 範例：`demo/soundlist.html`。

### 水下的聲音

```js
const water = Partmoor.createUnderwater({ sound, surfaceReach: 6, fullSpeed: 2 });   // 兩個數字是手感，照遊戲調
water.update({ under: headUnder, depth, speed });   // 每一格：頭在不在水下、水面下幾公尺、游速（公尺/秒）
sound.muffle(headUnder ? .7 : 0);                    // 遊戲別的聲音要不要跟著悶，由遊戲決定；水下聲音不受影響
water.set({ whales: true });                         // bells、drone、whales、volume（0～1）
water.destroy();
```

不另開 AudioContext：`sound.start()` 之前叫 `update` 沒事，之後自己接上；`createPause({ audio: () => sound.context })` 一起暫停。其他參數和預設值在 `src/av/underwater.js` 最上面（`UNDERWATER_DEFAULTS`）。展示頁 `demo/underwater.html`。離線算出的峰值（`sound` 音量 1）：預設 -7.4 dBFS、三個全開 -4.9 dBFS（`test/underwater.mjs`）。真機試聽：未實測。

## 引擎聲錄了好幾段轉速（`engine`）
`mixEngineLoops(rpm, loops, [from, to])`：`rpm` 用 `stepGearedEngine` 或 `stepCvtEngine` 給的 0～1；`loops` 是每段循環錄的時候每分鐘幾轉（由小到大），`from`、`to` 是 0 和 1 各代表幾轉。回傳 `{ revs, loops: [{ gain, rate }] }`：同時只有相鄰兩段有聲音，合起來跟一段一樣大聲。

## 鏡頭（WebGPU）

```js
const lens = Partmoor.createLens(THREE, TSL, { bend: .32, fringe: .014, shade: .93, grain: .09, sharpen: .3 });   // 不給就是預設（Partmoor.LENS）；手機想省就 blurSteps: 4，0 是不要動態模糊
const quad = new THREE.QuadMesh(lens.material), shake = Partmoor.createShake(); let gain = 1, was = null;          // shake 的數字在 Partmoor.SHAKE
// 每一格：
shake.update(dt, { x, z, yaw, pitch, shot }); lens.follow(shake, camera);                                        // 只有畫面晃，瞄準不受影響
lens.uniforms.gain.value = gain = Partmoor.stepExposure(gain, was, indoors, sunHeight, dt); was = indoors;
lens.uniforms.lens.value = isZombie ? 1 : 0;                                                                     // 0：沒有魚眼、色差、暗角，其他照舊
renderer.autoClear = false; quad.render(renderer);                                                               // 場景畫完才畫；它讀已經畫好的畫面，不用另外開一次繪製。包 try/catch，壞了就不畫
```

## 用現成還是自己寫（2026-12）

- **聲音：自己寫。** howler.js 還堪用，但要的「音速延遲、遠的變悶、每秒上限、現場合成」都得自己加，包起來比直接寫還長。
- **音效清單：自己寫。** 現成的聲音函式庫有多版本寫法的都綁自己的播放器；這裡只要一張表接 `sound` 和 `assets`，寫法從鐵皮末日的音效表搬來。
- **水下聲音：移植 [abyssal-garden](https://github.com/Noniv/abyssal-garden)（MIT）的 `audio.js` 改寫。** 音層和數值沿用；原版自己開 AudioContext、綁它的鏡頭、聲音一直開著，這裡改接 `sound`、由遊戲傳深度和游速、離水就拆掉。

## 拍照和自拍（`photo` `frontcam` `cutout` `portrait` `phoneturn`）

五個各自獨立，只拍風景就只要 `photo`。範例：`demo/selfie.html`（`?fake` 不抓模型）。

```js
// 拍風景：要在畫好那一格的同一段程式裡存，不然是黑圖
const canvas = Partmoor.composePhoto(renderer.domElement, { lines: ['地名', 'example.com'] });
const file = await Partmoor.photoFile(canvas, 'photo.png');
shareButton.onclick = () => Partmoor.shareIt({ files: [file] });   // 零件 share；不支援就 Partmoor.savePhoto(file)

// 自拍
const turn = Partmoor.createPhoneTurn(), cutout = Partmoor.createCutout(), figure = Partmoor.createFigure();
const cam = Partmoor.createFrontCam({ onClose: why => { turn.stop(); cutout.stop(); ui.off(why); } });
selfieButton.onclick = async () => {
  turn.ask();                                         // iPhone 要在按下的當下問，前面不能有 await
  const ready = cutout.load();                        // 這時才下載（傳輸約 2.1 MB）
  const got = await cam.open({ width: 640 }); if (!got.ok) return say(WORDS[got.why]);   // 照樣可以拍風景
  turn.start(); await ready;
};
// 每一格
const { yaw, pitch } = turn.step(seconds);            // 疊在遊戲的鏡頭上
if (cam.live) { cutout.step(cam.video, now); if (cutout.ready) figure.draw(g, w, h, cutout.picture); }
// 快門
Partmoor.composePhoto(canvas, { layers: [(g, w, h) => figure.draw(g, w, h, cutout.picture)], lines });
```

- `cam.open` 開不了時的 `why`：`denied` 不給權限、`none` 沒有鏡頭、`busy` 別的程式用著、`framed` 被嵌在別站、`inside` 在別的 app 的瀏覽器裡、`insecure` 不是 https、`missing` 沒有這功能、`failed`、`closed` 自己先關了。文字由遊戲寫。
- 鏡頭一定關：`close()`、切到背景、離開頁面、被系統收走，全部停掉每個 track，並叫 `onClose(why)`。
- 影像不離開頁面。先跟玩家講清楚再開鏡頭，那段文字由遊戲放。
- `cutout.look = Partmoor.sceneTone(canvas)` 讓人的亮度和色調靠近風景；`bright`、`smooth`（柔膚）、`tint` 也可以自己給。
- 跑不動時 `cutout` 自己降一級（輸入、輸出、每秒幾次一起降），現在第幾級看 `level`、每秒幾次看 `rate`。

預覽的邊緣（`cutout`，新參數，預設跟以前一樣）：

- `createCutout({ trim: 4, low: 0.4, high: 0.8, feather: [1, 1, 1], inset: [2, 1, 1], smear: 8 })`：邊緣移到畫面本身有變化的地方（guided filter），往外抹的顏色縮到貼著人。合成那一步比預設還快（抹的次數少）。
- `trim` 邊緣最多移幾 px、`trimBy` 多淡的邊也算、`smear` 抹出去的顏色有多粗（越小抹得越近）。
- `cutout.look = { calm: 1 }`：人臉亮到快沒細節時，把亮部收回來；光線正常的人不動（看 `glare`，0～1）。開了 `calm`，`bright` 調再高也不會變成一片白。

出圖用的去背（`portrait`）：

```js
if (!Partmoor.portraitTrouble()) portrait.load().catch(() => {});       // 預覽好了再背景下載；'saving' 省流量、'memory' 裝置說記憶體不到 4 GB、'missing' 瀏覽器做不到
// 快門：當下那一格鏡頭，加上同一刻的預覽當底
const rough = cutout.picture, person = portrait.loaded ? await portrait.cut(cam.video, { guard: rough }).then(cutout.dress, () => rough) : rough;
// 鏡頭關掉：portrait.release()
```

- 下載約 13.7 MB（模型 11.8、執行檔 1.8，壓縮後），瀏覽器會留著。鏡頭開大一點才有細節：`cam.open({ width: 1280, height: 960 })`（`height` 是新的，不給就照舊）。
- 在背景執行緒跑，畫面不停。雲端機器單執行緒：短邊 448 約 1.4 秒、384 約 0.9、512 約 1.5～1.7（`size`）。**真手機未實測。**
- 一次只切一張。切不出來會丟錯誤，`why` 是 `early` 還沒好、`busy`、`slow` 超過 `timeout`（5 秒）、`released`、`failed`。超時或壞掉就把執行緒和記憶體收掉，要再用得重新 `load()`。
- `guard` 給同一刻的粗略去背：人身中間不會破洞，房間裡別的東西不會留下。
- 回來的是原本的亮度；`cutout.dress(canvas)` 套上跟預覽一樣的 `look`。
- 測試或換別的做法：`loader`；自己放檔案：`files`。

用現成還是自己寫：

- **出圖的去背：用現成。** MODNet（ZHKKKe/MODNet，Apache-2.0）的 ONNX 檔，來源是 Hugging Face `Xenova/modnet` 的 `model_fp16.onnx`，雜湊相同，從 npm `@newbiecheng/no996-models-vision` 0.2.0 抓（附授權全文）。同一來源的量化版只有一半大，但淺色皮膚和白髮會破洞，不用。執行用 `onnxruntime-web` 1.22.0（MIT）：1.31.1 速度一樣、下載多 1.4 MB。邊緣的顏色（把透過來的牆減掉）自己寫。
- **找出人在哪：用現成。** `@mediapipe/selfie_segmentation` 0.1.1675465747（Google 官方 npm，Apache-2.0），程式和模型在同一個套件，版本鎖死、逐檔比對雜湊，對不上就不執行。較新的 `tasks-vision` 要另外從 Google 的網址抓模型；1.x 版會回報使用數據。要自己放檔案就給 `files: { roots: [你的網址], hashes: CUTOUT_FILES.hashes }`。
- **邊緣、拖拉、合成、開關鏡頭、轉手機：自己寫。** 現成的多半綁視訊會議或整套相機介面。
- 沒在真的手機上量過速度；軟體繪圖的機器每秒 8～10 次。

踩過的坑：

- ONNX Runtime 的 `bundle` 版放在 `blob:` 網址的執行緒裡會去找旁邊的檔而失敗：用沒打包的版本，把膠水檔和執行檔的網址都給它（`portrait`）。
- 執行緒裡沒人接的錯誤不會傳回來，頁面會一直等：接 `unhandledrejection` 再回報（`portrait`，`test/selfie.mjs` 會抓）。
- 交給執行緒的函式是用文字送過去的，不能用到外面的東西：`finishPortrait` 全部寫在自己裡面，有測試。
- 用粗略去背把「遠處」清掉，會把它沒看到的手臂也切掉：改成跟人連在一起的都留（`portrait`）。
- 邊緣的顏色有一半是原本的房間，直接用柔邊去切會有一圈白邊：顏色改從人身內側往外推（`cutout`，`test/selfie.mjs` 會抓）。
- 肩膀超出鏡頭會被切成一條直線：左右兩側淡出（`cutout` 的 `sides`）。
- 找人是非同步的，等遮罩回來鏡頭已經往前走，邊緣會拖在動的人後面：用送去找的那一格來切（`cutout`）。
- 瀏覽器還在問權限時玩家就關掉，晚到的鏡頭會一直亮著：晚到就直接停（`frontcam`）。

## 已經踩過的坑

- `sound` 的循環聲移動時用整體的距離法則，漏掉那個聲音自己的 `near`、`range`：`move` 要帶同一套（`sound`）。

- iPhone 回到前景後，聲音只能在點擊當下恢復；來電時狀態是 `interrupted`，不是 `suspended`。
- 上千支箭同時響會爆音又卡：`sound` 每秒有上限，總輸出有壓縮。
- 水下聲音接在 `sound.out` 上，遊戲一叫 `muffle` 就把氣泡和水聲一起悶沒了：接 `sound.direct`（`underwater`）。
- 暫停時字幕自己跑完：`caption` 暫停就不計時。
- 畫面轉 90 度畫時瀏海內距要換邊：拼出來的 `env(safe-area-inset-${邊})` 打包工具認不到。`dash`、`caption` 四邊寫全、先讀 `--pm-safe-` 變數。
