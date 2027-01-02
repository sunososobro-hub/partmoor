# 會起伏的海、拍岸的浪、撞上硬東西的水花（`src/world/sea/`）

零件：`seawaves` `surf` `seaspray`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 海浪（`seawaves`，WebGPU 和 WebGL 2）

只管**浪的形狀**：水面高低、法線、浪花多寡。水色、倒映的天空、岸邊泡沫沿用 `water` 的 `clearWaterNodes`（[land.md](land.md#水草地面)）；真實的風浪數字從 `weather`（[net.md](net.md#真實天氣weather)）來，名字和單位一樣，直接餵。

```js
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';                 // renderer 用 WebGPURenderer，先 await renderer.init()
const sea = Partmoor.createSeaWaves(THREE, TSL, { renderer, tier: 手機 ? 'light' : 'auto', windSpeed: 7, windFrom: 45, fetch: 90, swellHeight: 1.8, swellPeriod: 8.8, swellFrom: 60 });
const at = TSL.positionGeometry.xz.add(center);                                         // 水靜止時這個頂點在哪（公尺）。不能用 positionWorld：那已經被浪推過了
const waves = sea.waves({ at, waterDepth, shore, spacing });                            // 水深、離岸或離牆幾公尺、頂點間距；沒有岸就不給
material.positionNode = TSL.vec3(at.x, level, at.y).add(waves.offset);                  // 一定要加上去，其他幾樣靠它
const s = Partmoor.clearWaterNodes(TSL).surface({ picture, at: TSL.positionWorld.xz, time, toEye, sky, shore, waves }, { bank: 0, strands: 0 });   // 多給 waves 就好
sea.update(dt, player.x, player.z);                                                     // 每格畫之前一次
sea.set(weather.values);                                                                // 隨時可換，每格叫也行（最多每半秒重算一次）；不是數字的欄位跳過
const { height, normal } = sea.surfaceAt(x, z, { waterDepth: 3, shore: 20 });           // 某點水面比平均水面高幾公尺、朝哪；給游泳和船
```

### 參數

| 名字 | 是什麼 | 單位 | 預設 |
|---|---|---|---|
| `windSpeed` | 10 公尺高風速 | m/s | 7 |
| `windFrom` | 風**從哪來**，正北 0、順時針（東 90） | 度 | 0 |
| `fetch` | 風吹過多長的海面 | km | 90 |
| `swellHeight` | 湧浪示性波高 | m | 1.8 |
| `swellPeriod` | 湧浪譜峰週期。深水波長 = 1.56 × 週期²（`swellWavelength`） | s | 8.8 |
| `swellFrom` | 湧浪**從哪來** | 度 | 0 |
| `north` | 遊戲的 [x, z] 哪邊是北；東在北的右手邊（從上往下看） | | `[0, -1]` |
| `most` | 示性波高上限，超過就整片等比例壓低（颱風天） | m | 6 |
| `choppiness`、`foam` | 浪尖多尖、白浪多少（0 = 沒有） | | 1、1 |

- **方向只有一種慣例：從哪來**，跟氣象報告一樣。浪往反方向走，零件裡面自己換（`travelWay`）。
- `waves` 輕量檔幾道波；`foamArea`、`foamCells` 完整檔的浪花留在玩家四周幾公尺、多細；`heightWaves` 查高度算幾道波；`seed`。這幾個和 `north`、靠岸的兩個只有建立時能給。全部在 `Partmoor.SEA_WAVES`。
- 地圖原點會搬的：`sea.setOrigin(x, z)`（遊戲的 [0, 0] 在不動的座標裡是哪裡），浪不會跳。多人要同一片海：同 `seed`、同一組數字、對 `sea.seconds`；完整檔才對得上，輕量檔換過天氣後各裝置的浪會不同步。

### 兩檔，同一組參數

| | 完整 `full` | 輕量 `light` |
|---|---|---|
| 怎麼算 | 運算著色器做 FFT：4 塊 128 × 128，約 1.9 萬道波 | 16 道波在頂點相加 |
| 要什麼 | WebGPU，**three.js r183 以上** | WebGPU 或 WebGL 2，r180 以上 |
| 浪花 | 會留在水面上，幾秒散掉 | 只有正在碎的浪尖 |
| 多用的顯示卡記憶體 | 10.5 MB（緩衝 6.3、貼圖 4.2） | 不到 1 KB |
| `surfaceAt` 跟畫面差多少 | 風 7 湧浪 1.8：約 0.06 公尺；風 15 湧浪 3.5：約 0.12 公尺（均方根；`sea.heightError` 隨時問得到）。想更準調大 `heightWaves`；1600 道一次約 0.1 毫秒 | 風 15 湧浪 3.5：0.002 公尺 |

- `tier: 'auto'` 是「跑得動就完整」，**不會認手機**：手機由遊戲給 `'light'`。指定 `'full'` 卻跑不動會提醒並改用輕量；實際用哪檔看 `sea.tier`。
- 0.170 沒有 `workgroupArray`、`StorageArrayTexture`；r180 到 r182 讀陣列貼圖的指定層級會寫錯著色器。這些版本都自動用輕量檔。
- `surfaceAt` 的誤差還要加上網格：浪比頂點間距的兩倍短就畫不出來。

### 靠岸

- 水深 0、岸上、牆邊：水面完全不動。往外照水深放開：浪高不超過水深的 `shallowShare`（.6），單點高低不超過水深的九成，所以不會露出海底，也不會漫過沙灘。
- 碼頭、消波塊這種「水還深就碰到牆」的，用 `shore`（離牆幾公尺）：最後 `shoreWidth`（15）公尺收平。只給水深收不住。
- 靠岸變陡、碎掉、湧上沙灘是另一個零件：[`surf`](#拍岸的浪surfwebgpu)，吃這裡的同一片海。
- `sea.offsetAt({ at, waterDepth, shore, spacing })`：只要位移（跟 `waves().offset` 同一組數字），可以放在運算著色器裡；`sea.way`：整片浪往哪走，單位向量 [x, z]。

### 外海的樣子：白沫、明暗、顏色（`streaks` 加 `offshore`）

兩邊各開一個，少一個就是原本的樣子。平靜到暴風用同一組設定，跟著風浪數字自己變。

```js
const sea = Partmoor.createSeaWaves(THREE, TSL, { renderer, streaks: 1, windSpeed: 15, … });      // 建立時就要大於 0，之後才能用 sea.set({ streaks }) 調
const s = water.surface({ picture, at, time, toEye, sky, waves, toSun: 往太陽的單位向量 }, { offshore: 1, bank: 0, strands: 0 });   // toSun 可不給
```

| 名字 | 在哪 | 是什麼 | 預設 |
|---|---|---|---|
| `streaks` | `createSeaWaves` | 順著風拉長的舊泡沫。風 6 m/s 以下沒有，16 m/s 全部 | 0 |
| `offshore` | `surface` 的第二個參數 | 新樣子開多少，0 到 1 | 0 |
| `sea` `lit` | 同上 | 大浪時的水色；浪頭和含氣泡的水透出來的光 | `#28575d`、`#4e9a86` |
| `shade` `crestLight` | 同上 | 浪谷多暗、浪頭多亮 | .45、1 |

- `waves()` 多給三樣，`clearWaterNodes` 自己會用：`film`（舊泡沫）、`crest`（浪高除以示性波高的一半，低於 2.5 公尺的海會縮小）、`blow`（風往哪吹、泡沫拉得多開）。`surf.waves()` 會接過去，碎浪那塊自己淡出。
- 白浪要更多還是用 `foam`；示範頁的中浪給 6。
- 完整檔的舊泡沫要半分鐘才積滿；剛開始和走到新地方時先照當下的浪頭猜，不會是空的。輕量檔沒有記憶，直接畫在浪頭和背風的那一面。
- 天黑跟著 `sky` 的顏色變暗，不用另外調。
- `strands: 0` 才省得到那兩次讀圖；開了 `offshore` 每個像素讀 `picture` 8 次，原本 11 次。完整檔多用 2 MB 緩衝。

原作（它庫裡自己附的圖，**不是同一個鏡頭**）、修改前、修改後；中間和右邊是同一秒、同一個鏡頭。由上到下是暴風、中浪、平靜：

![並排](../demo/offshore-compare.jpg)

手機輕量檔，直拿、橫拿，每組左邊是修改前：![手機](../demo/offshore-phone.jpg)

從 150 公尺高俯看、從 40 公尺高遠看，左邊修改前：![俯看和遠看](../demo/offshore-far.jpg)

**每格時間**（軟體繪圖，只能互相比；**真的電腦和手機都未實測**）。同一頁、同一片浪，31 格的中位數，量兩輪；完整檔 9 格：

| | 修改前 | 修改後 |
|---|---|---|
| 390 × 844 直拿，輕量，WebGL 2，大浪 | 231、231 ms | 219、219 ms |
| 390 × 844 直拿，輕量，WebGL 2，平靜 | 230、222 ms | 226、229 ms |
| 844 × 390 橫拿，輕量，WebGL 2，大浪 | 390、394 ms | 354、362 ms |
| 844 × 390 橫拿，輕量，WebGL 2，平靜 | 409、404 ms | 385、372 ms |
| 1000 × 600，完整，WebGPU，大浪 | 算 197、畫 532 ms | 算 210、畫 545 ms |

### 網格

`seaSheet({ near, far, around })` 給一張圓的水面（近密遠疏、沒有接縫），跟著鏡頭放，頂點位置加上鏡頭的 x、z；`spacing` 屬性直接接 `waves()`。電腦 `around` 160 到 200，手機 96、`near` .6。地圖自己有水面網格的就用自己的，把頂點間距告訴 `spacing`。

### 看起來怎樣

`demo/seawaves.html`：風速和湧浪可拉，三個位置（外海、沙灘、碼頭），浮標用 `surfaceAt` 漂。同一個鏡頭，由上到下是風 2.5 湧浪 0.3、風 7 湧浪 1.8、風 15 湧浪 3.5；左完整、右輕量：

![三種海況](../demo/seawaves-three.jpg)

最大的那種海況，沙灘和碼頭邊：![靠岸](../demo/seawaves-shore.jpg) 手機直拿：![直拿](../demo/seawaves-portrait.jpg) 手機橫拿：![橫拿](../demo/seawaves-landscape.jpg)

**每格時間**（軟體繪圖，只能互相比；**真的電腦和手機都未實測**）。「平」是同一張網格、同一種水、沒有浪：

| | 平 | 輕量 | 完整 |
|---|---|---|---|
| 1000 × 600，WebGL 2 | 501 ms | 596 ms | 沒有 |
| 1000 × 600，WebGPU | 347 ms | 448 ms | 981 ms |
| 390 × 844 直拿，WebGL 2 | 154 ms | 181 ms | 沒有 |
| 844 × 390 橫拿，WebGL 2 | 241 ms | 273 ms | 沒有 |

軟體繪圖把運算著色器放在 CPU 上跑，完整檔在這裡特別吃虧。換一次天氣數字：完整檔約 6 毫秒、輕量檔約 2 毫秒。

## 拍岸的浪（`surf`，WebGPU）

玩家四周 64 公尺見方的水一格一格算（淺水方程）：浪靠岸變陡、碎掉、沖上沙灘、退回去，繞過礁石，留下泡沫和濕沙。外海、風浪數字、方向都是 `seawaves` 的；水色、倒影、波紋都是 `clearWaterNodes`（[land.md](land.md#水草地面)）的，這裡不另做一套水。

```js
const sea = Partmoor.createSeaWaves(THREE, TSL, { renderer, tier: 手機 ? 'light' : 'auto', windSpeed: 6, windFrom: 340, swellHeight: 1.5, swellPeriod: 6.2, swellFrom: 20 });
const surf = Partmoor.createSurf(THREE, TSL, { renderer, sea, ground: (x, z) => 地面比平靜水面高幾公尺, tier: 手機 ? 'phone' : 'auto', sun: 往太陽的方向 });
scene.add(surf.object);                                                                  // 碎浪的白頭和水花
// 水面：一張網格從沙灘鋪到天邊。中心要放在格子上（surfSheetAt），不然碎浪會抖
const { position, spacing, index } = Partmoor.surfSheet({ tier: surf.tier, far: 5000 }), at = TSL.positionGeometry.xz.add(center);
const waves = surf.waves({ at, waterDepth, spacing: TSL.attribute('spacing', 'float') });   // 跟 sea.waves() 同樣的輸入；範圍外就是那片海
material.transparent = true; material.positionNode = TSL.vec3(at.x, 0, at.y).add(waves.offset);
const s = water.surface({ picture, at: TSL.positionWorld.xz, time, toEye, sky, waves, clip: false, shore: waves.depth.mul(6).add(.5) }, { bank: 0, strands: 0, reflection: .5 });   // 在 colorNode 的 Fn 裡
opacity = waves.edge.mul(s.opacity);                                                     // 淺的地方看得到沙、水邊收乾淨；waves.edge 很小的 Discard
// 沙灘的材質：浪退了以後變深、變亮、留下泡沫
const g = surf.ground(TSL.positionWorld.xz);                                             // g.wet、g.film、g.bubbles、g.depth；畫泡沫用 g.lace
// 每格，畫之前，照這個順序。中心放在鏡頭前面十公尺左右最划算
sea.update(dt, x, z); surf.update(dt, x, z); center.value.set(...Partmoor.surfSheetAt(x, z, { tier: surf.tier }));
for (const { x, z, force, loud } of surf.takeHits()) 放浪聲(x, z, loud);
```

### 給它什麼

| 名字 | 是什麼 | 預設 |
|---|---|---|
| `ground(x, z)` | 地面比平靜水面高幾公尺（水下是負的）；不是數字就當深海。走動時每格最多問 1284 次（手機 644 次） | 一定要給 |
| `tier` | `'auto'`（跑得動就 `full`）、`'full'`、`'phone'`、`'light'`。**不會認手機**。實際是哪檔看 `surf.tier` | `'auto'` |
| `foam` `drops` | 泡沫多少；白頭和水花多少（0 = 不畫也不算） | 1、1 |
| `soak` | 薄水滲進沙裡多快；岩岸、水泥給 0 | 1 |
| `drySeconds` | 濕沙幾秒乾 | 13 |
| `clearness` | 1 / 幾公尺深就看不到底。1 很清、2.4 乾淨的沙岸、5 濁；只能建立時給 | 2.4 |
| `fade` | 最外面幾公尺慢慢接回外海；只能建立時給 | 10 |
| `hitForce` | 比這個小（kN/m）的不回報 | .12 |
| `sun` `sunColor` `skyColor` | 往太陽的方向、陽光和天光（線性）。白頭和水花不吃遊戲的燈，天黑要自己調低 | 白天 |

- 除了寫「只能建立時給」的，都能用 `surf.set({...})` 隨時改。**浪多大、從哪來只在 `sea` 那邊改**（`sea.set`）：平靜就輕輕舔岸，大浪才碎得大。
- `surf.update(dt, x, z, true)`：一次把地面讀完，放在載入畫面後面。
- 地圖原點搬了：`sea.setOrigin(x, z)` 之後馬上 `surf.setOrigin(x, z)`。地面晚到或變了（圖磚載好）：`surf.groundChanged()`，分好幾格重讀，水留著。
- 一下子跳很遠：那邊重新讀地面，讀完一秒內浪慢慢起來（`surf.ready` 0 到 1），這段時間畫的是原本的海，不會破。
- `waves()` 比 `sea.waves()` 多的：`lather`（泡沫的濃淡和亮度）、`glow`（光穿過浪頭）、`through`（看得到多少底）三個 `clearWaterNodes` 自己會用；`depth` 這一點的水深、`edge` 水邊的淡出、`share` 這一點有幾成是碎浪算出來的。
- 沙灘上留下的泡沫：`ground().bubbles` 只是**有多少**，`lace` 才是**畫出來的樣子**（0 到 1，有洞、邊緣薄，不會一格一格重複），直接拿來混白色就好，不要自己拿一張小圖去切 `bubbles`。`lace` 有用到才算、只能在像素裡用；乾的地方不讀貼圖。
- `waterDepth` 和 `ground` 要講同一件事（在 2 公尺以上的深度對不起來，接縫就看得見）。

### 三檔

| | `full` | `phone` | `light` |
|---|---|---|---|
| 給誰 | 電腦 WebGPU | 手機 WebGPU | 沒有 WebGPU，或 three.js 比 r183 舊 |
| 格子 | 321 × 321，20 公分 | 161 × 161，40 公分（範圍一樣大） | 沒有：`waves()` 就是 `sea.waves()`，岸邊照舊收平 |
| 每 1/60 秒算幾次 | 2 | 1 | 0 |
| 白頭、水花同時最多 | 960、16384 片 | 240、2560 片 | 沒有 |
| 沖灘、泡沫、濕沙、打到岸的回報 | 有 | 有 | 沒有（`wet` 是 0、`takeHits()` 是空的） |
| 顯示卡記憶體（算出來的） | 約 19 MB，含水面網格 | 約 7 MB，含水面網格 | 0 |

`phone` 比 `full` 少的：碎浪的前緣圓一點、泡沫的邊糊一點、白頭和水花少、走遠 26 公尺就不畫白頭（`full` 38 公尺）。「隔格更新」沒做：一格一次已經是最省的走法，再省浪會跑超過一格、算壞；真機量了不夠再說。

### 看起來怎樣

`demo/surf.html`（平靜、中浪、大浪，換位置，沿岸走；手機打開就是 `phone` 檔，不能用 WebGPU 的會寫出來並退回原本的海）。

同一片沙灘、同一個鏡頭，左邊是原作，中間 `full`，右邊 `phone`（原作的進浪是它自己的，挑相近的時刻；中間和右邊是同一秒）：

![並排](../demo/surf-compare.jpg)

![俯看](../demo/surf-compare-top.jpg)

濕沙和泡沫放大看，左邊 0.90.0 以前、中間現在、右邊原作（前兩欄同一秒，原作挑相近的時刻；原作的沙子是它的濕度接在一片素沙上，只看乾濕）：

![放大](../demo/surf-edges.jpg)

俯看、三種海況、手機、走路那幾張是 0.81.0 拍的，泡沫的邊比現在硬。

三種海況：![三種海況](../demo/surf-three.jpg) 手機直拿、橫拿：![手機](../demo/surf-phone.jpg) 沿岸走 200 公尺，每 20 公尺一張：![走路](../demo/surf-walk.jpg)

**每格時間**（軟體繪圖，只能互相比；**真的電腦和手機都未實測**）。「原本的海」是同一頁、同一片浪、`surf` 在 `light`。算＝運算著色器，畫＝整個畫面：

| | 原本的海 | 有 `surf` |
|---|---|---|
| 1000 × 600，`full`（外海完整檔） | 算 165、畫 1082 ms | 算 238、畫 3293 ms |
| 1000 × 600，`phone`（外海輕量檔） | 算 0、畫 885 ms | 算 15、畫 1594 ms |
| 390 × 844 直拿，`phone` | 算 0、畫 377 ms | 算 15、畫 743 ms |
| 844 × 390 橫拿，`phone` | 算 0、畫 546 ms | 算 15、畫 1211 ms |

解法本身很便宜，貴的是畫：水面網格密、泡沫每個像素多讀幾次貼圖。離岸很遠、看不到沙灘時不要叫 `surf.update()`、把水面換回原本那張，就完全沒有這筆。

## 浪撞上硬東西的水花（`seaspray`，WebGPU）

浪打到堤防、消波塊、礁石，往上噴一片水幕，撕成水絲和霧，隨風飄、落下，從牆面流回去，落回水面的地方留白沫。水是 `surf` 那片水：哪裡水多深、往哪流、多快都從它讀，**沒有 `surf` 就沒有水花**。

```js
// sea、surf 照上一節。surf 的 ground(x, z) 要包含牆和礁石（那裡就是牆頂的高度），水才會撞上去
const spray = Partmoor.createSeaSpray(THREE, TSL, { renderer, surf, sun: 往太陽的方向, windSpeed: 12, windFrom: 20 }); scene.add(spray.object);
spray.place({
  walls: [{ line: [[60, 0], [-60, 0]], top: 3.1 }],                                     // 牆面碰到平靜水面的那條線；沿著線走，海在右手邊（從上往下看，x 向右、z 向下）。反了就 flip: true
  blocks: [{ x: -8, z: -4.4, radius: 2.7, top: 2.3 }],                                  // 礁石、消波塊：水面上的半徑、高
});
// 每格，照這個順序；鏡頭先擺好
sea.update(dt, x, z); surf.update(dt, x, z); spray.update(dt, camera); renderer.render(scene, camera);
for (const { x, y, z, loud, height, force } of spray.takeHits()) 放撞擊聲(x, y, z, loud);
spray.set(weather.values);                                                              // 風向風速，跟 seawaves 同名同單位
```

### 給它什麼

| 名字 | 是什麼 | 預設 |
|---|---|---|
| `walls[]`：`line` `top` `flip` `closed` | 牆線、牆頂比平靜水面高幾公尺、海在左手邊、頭尾相接 | `top` 2 |
| `walls[]`：`slope` `rough` `thick` | 每高一公尺往後退幾公尺（0 直立，斜坡堤 1.5）；0 平滑到 1 一堆亂石（噴得散、矮一點、沒有順牆流的水絲）；牆多厚（兩面都是水的防波堤要給） | 0、0、很厚 |
| `blocks[]`：`x` `z` `radius` `top` `rough` | 一顆一顆的東西 | `rough` .7 |
| `amount` `height` `gentle` | 多濃（0 = 不噴）、多高、多輕的不噴 | 1、1、.18 |
| `windSpeed` `windFrom` `north` | 風（10 公尺高，從哪來）；`north` 只能建立時給 | 7、0、`[0, -1]` |
| `sun` `sunColor` `skyColor` | 不吃遊戲的燈，天黑要自己調低 | 陰天偏亮 |
| `far` | 離鏡頭幾公尺以外不噴 | 46 |
| `tier` | `'auto'` 跟著 `surf`；`'full'`、`'phone'`、`'light'`（什麼都不畫） | `'auto'` |

- 除了寫「只能建立時給」的，都能用 `spray.set({...})` 隨時改。
- `place()` 每次給**全部**的牆和物件，幾公里也可以，零件自己挑鏡頭附近、`surf` 範圍內（離中心約 25 公尺）的；一塊地圖來了或走了就再叫一次，位置沒變的繼續噴，不會斷。
- **什麼時候噴**：牆腳的水往牆衝的速度；還沒碎的長浪在牆前看起來不動，就用「水位多高、正在往上漲、是不是正對著浪」換算它原本的速度。擦過去的、背對浪的不算。每秒約 1.7 公尺以下不噴。
- **噴到哪**：沒有高過牆頂的一直在牆的外面，風再大也不穿過去；高過牆頂的可以被風帶到陸地上空，落到地面就不見。地面多高看 `surf` 的 `ground`。
- `takeHits()`：`power`、`loud` 0 到 1，`height` 大部分的水噴多高（公尺，最細的霧會更高），`force` 每公尺牆受多少力（kN）。一道浪沿著牆跑，每 6 公尺報一次，晚 0.1 到 0.3 秒。`surf.takeHits()` 也會報同一個地方，聲音挑一個放。
- **白沫只在水深 2.5 公尺以內看得清楚**，3.2 公尺以上完全沒有：`surf` 到那個深度就交給外海畫。水花本身不受影響。
- 地圖原點搬了：`sea`、`surf` 之後馬上 `spray.setOrigin(x, z)`。
- 不是畫到畫布、而是畫到別的尺寸：`spray.update(dt, camera, { width, height })`。倒影、陰影的鏡頭用 `layers` 避開 `spray.object`。

### 兩檔

| | `full` | `phone` |
|---|---|---|
| 沿牆每隔多遠一個噴點、最多幾個 | 40 公分、256 | 80 公分、96 |
| 一次撞擊幾片、同時最多幾片 | 48、23 萬 | 24、2.4 萬 |
| 水花那張圖是畫面的幾倍 | .75 | .5 |

形狀、時間、飄法是同一條式子，`phone` 每片大一點、片數少。同時太多就少收新的，已經在空中的不會突然消失。**平靜時不算也不畫**（`spray.active` 是 `false`）。

### 看起來怎樣

`demo/seaspray.html`（堤防、消波塊、礁石；平靜、中浪、大浪；換位置）。左邊是原作 beacon 場景（它庫裡附的圖），右邊 `full`：

![並排](../demo/seaspray-compare.jpg)

左邊原作，中間消波塊，右邊礁石（`full`）：![消波塊和礁石](../demo/seaspray-places.jpg) 平靜（不噴）、中浪、大浪（`phone`）：![三種海況](../demo/seaspray-three.jpg) 手機直拿、橫拿（`phone`）：![手機](../demo/seaspray-phone.jpg)

**每格時間**（軟體繪圖，只能互相比；**真的電腦和手機都未實測**）。同一頁、同一片浪，量的是大浪正打在整排堤防上、水花最多的那幾格。算＝更新和水花那張圖，畫＝整個畫面：

| | 沒有水花 | 有水花 | 空中幾片 |
|---|---|---|---|
| 390 × 844 直拿，`phone` | 算 4、畫 803 ms | 算 237、畫 919 ms | 1 萬 |
| 844 × 390 橫拿，`phone` | 算 5、畫 1359 ms | 算 261、畫 1461 ms | 1 萬 |
| 1000 × 600，`phone` | 算 5、畫 1790 ms | 算 297、畫 1986 ms | 1 萬 |
| 1000 × 600，`phone`，平靜 | 算 5、畫 1542 ms | 算 9、畫 1548 ms | 0 |
| 1000 × 600，`full` | 算 32、畫 2945 ms | 算 1286、畫 3176 ms | 4 萬 |

軟體繪圖把顯示卡的事都放在 CPU 上，片數多的特別吃虧。多用的顯示卡記憶體（算出來的）：`phone` 約 2 MB、`full` 約 12 MB，加上那張水花圖（每像素 8 位元組）。

## 用現成還是自己寫（2027-01）

- **頻譜、FFT、浪花從 [web-ocean](https://github.com/Noniv/web-ocean) 移植**（MIT，`a07c7fd`，全文在 `NOTICE`），改寫成 TSL，three.js 才管得到它的資源。沒搬：天空、雲、後製、鏡頭、最細的兩塊（小波紋由 `clearWaterNodes` 畫）、每塊 256（原作一塊只用到 32 圈波，128 夠畫）。
- 跟原作不同：湧浪給週期不給波長；方向是「從哪來」；風浪有上限，原作在小風配長距離時會一直長大；每種浪的總高度照數字校回來；白浪多寡照風速（Monahan 1980，10 m/s 約百分之一的海面），不用調門檻；遠處粗糙度直接從頻譜算，少一張貼圖。
- **拍岸的浪從 [three-waterworks](https://github.com/voyager-so/three-waterworks) 移植**（MIT，`30473b0`，全文在 `NOTICE`），不整包引入，因為：範圍固定在世界原點、搬不動；它連水色、天空、外海一起畫，這裡已經有 `seawaves` 和 `clearWaterNodes`；整包 `import` 自己的 three.js，這裡的零件由遊戲傳。搬來的是淺水的算法、泡沫怎麼跟著水走、濕沙、水邊的高低、泡沫的洞、白頭、水花。沒搬：天空、船、河、瀑布、中空的浪管（`barrel`）、十幾萬片跟著水漂的泡沫（改用一張紋路跟著水走）、水底的光紋、折射（直接透明）。
- 跟原作不同：格子繞圈放，範圍跟著玩家走；進來的浪是 `seawaves` 的；結果寫進三張貼圖，材質和別的網格都能讀；手機檔格子放大一倍、每 1/60 秒只走一步。
- **撞擊的水花從同一個庫移植**（`src/impact-plumes.ts`、`src/spray-cloud.ts`；beacon 場景用的是這兩個，`rock-spray.ts` 是另一種較簡單的扇形）。不整包用：它從河道的格子自己找牆、撞擊點綁在固定範圍，這裡改成遊戲給牆線和物件，只留鏡頭附近的。加的：不穿牆、落地就消失、斜坡、亂石、順牆流的水絲、風向、依片數上限收新的、只畫活著的、平靜時整個停掉。沒搬：燈塔平台邊緣流下來的水。
- **外海的白沫從 three-waterworks 移植**（`src/spindrift.ts` 的 `sprayLace`、`demo/beacon-weather.ts` 的 `galeWater`）：順著風拉開、破洞、碎浪和舊泡沫分兩層、含氣泡的水偏綠。改掉的：原作每個像素現算五層雜訊，這裡改讀 `rippleNoise` 那張圖四次。粗糙海面的反光多少用 Bruneton 等人 2010 的平均 Fresnel 式子。沒搬：它的頻譜、雲、滾動的浪唇、跟著浪跑的飛沫。
- three.js 範例的 Ocean、Water 只有平面波紋，或要多畫一次場景。

## 已經踩過的坑

- FFT 的第 0 點在貼圖第 0 格的**正中央**：取樣少加半格，最大那塊就差 4 公尺，查到的高度跟畫面最多差 1.2 公尺。
- `textureStore(…).depth(層)` 會另外生一個節點，原本那個沒有層的已經寫進著色器，編不過：直接設 `.depthNode`。
- 輕量檔換風速時頻率跟著變，乘上已經過的秒數會整片跳：相位一格一格累加，換的時候以玩家的位置接起來。
- 湧浪很窄，落在格子中間會少掉一截高度：每種浪算完再照該有的總能量校回來。
- 天氣零件慢慢變，等於每格都換數字：重算限成半秒一次。
- 浪收平的地方跟沒有浪的水面接不起來，從高處看有一圈亮邊：遠處的水面本來就會變粗糙，`clearWaterNodes` 給了 `waves` 卻只看浪的粗糙度。改成浪只會加上去（`water`）。
- 泡沫的紋路跟著水走久了，被水流剪成一條條長絲：相鄰兩格的紋路差超過一格寬就拉回來一點（`surf`）。
- 半透明的薄水，泡沫和倒影的顏色被水色沖掉，水邊多一條青色的線：每一層照自己佔多少分回去（`clearWaterNodes` 給了 `through` 才會）。
- `toReadOnly()` 改的是原本那個節點，後面的運算著色器就寫不進去：要唯讀就用同一塊緩衝另外開一個節點（`surf`）。
- 退水後的濕沙一整排同樣的花樣：示範頁拿一張 0.61 公尺見方的圖去切 `bubbles`，泡沫淡的時候整片都剛好在門檻上，貼圖的格子就露出來。花樣改由零件給（`ground().lace`）：三層大小不整除、各轉一個角度，粗的推著細的走；沙子的顆粒也照這樣疊，對比放低（`surf`）。
- 泡沫像剪紙：蓋住多少一過門檻就是 1，薄的地方也一樣白。改成照厚度慢慢變透明、薄的地方先從氣泡之間的洞透出水來；剛碎的浪頭照舊是厚的，不然浪前緣的蓬鬆會不見（`surf`）。
- 長浪打到直立的牆，進來的和彈回去的抵消，牆前的水幾乎不動，只看流速就永遠不噴：改成也看水位多高、是不是正在漲（`seaspray`）。
- 一百公尺外的白沫整個不見：法線圖縮小後浪頭被平均掉，過不了門檻。門檻照這個像素還看得到幾成坡度換算（`seawaves` 的 `streaks`）。
- 浪谷壓暗照「浪高的幾成」算，平靜的海也會一塊一塊發黑：示性波高 2.5 公尺以下照比例收掉（`seawaves` 的 `crest`）。
- 泡沫的花樣一格一格排整齊：每層讀圖都轉一點角度，再被上一層推著走（`water` 的 `offshore`）。
- `surf` 那塊水最外圈 6 公尺是跟著外海走的，不管那裡有沒有牆，水花會一直噴：靠邊的不算（`seaspray`）。
- 同一塊緩衝在一個運算著色器裡不能又讀又寫：留白沫的另開一個（`seaspray`）。
- 問「這片水花底下的地多高」時，貼著牆的那一格一半是牆：貼牆的往外問一格，其他的問自己那格；全部都往外問，背後陸地的邊緣就有水花掉進地裡（`seaspray`）。
