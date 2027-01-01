# 會起伏的海（`src/world/sea/`）

零件：`seawaves`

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
- 沒做：浪靠岸轉彎、變陡、捲起來、湧上沙灘。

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

## 用現成還是自己寫（2027-01）

- **頻譜、FFT、浪花從 [web-ocean](https://github.com/Noniv/web-ocean) 移植**（MIT，`a07c7fd`，全文在 `NOTICE`），改寫成 TSL，three.js 才管得到它的資源。沒搬：天空、雲、後製、鏡頭、最細的兩塊（小波紋由 `clearWaterNodes` 畫）、每塊 256（原作一塊只用到 32 圈波，128 夠畫）。
- 跟原作不同：湧浪給週期不給波長；方向是「從哪來」；風浪有上限，原作在小風配長距離時會一直長大；每種浪的總高度照數字校回來；白浪多寡照風速（Monahan 1980，10 m/s 約百分之一的海面），不用調門檻；遠處粗糙度直接從頻譜算，少一張貼圖。
- three.js 範例的 Ocean、Water 只有平面波紋，或要多畫一次場景。

## 已經踩過的坑

- FFT 的第 0 點在貼圖第 0 格的**正中央**：取樣少加半格，最大那塊就差 4 公尺，查到的高度跟畫面最多差 1.2 公尺。
- `textureStore(…).depth(層)` 會另外生一個節點，原本那個沒有層的已經寫進著色器，編不過：直接設 `.depthNode`。
- 輕量檔換風速時頻率跟著變，乘上已經過的秒數會整片跳：相位一格一格累加，換的時候以玩家的位置接起來。
- 湧浪很窄，落在格子中間會少掉一截高度：每種浪算完再照該有的總能量校回來。
- 天氣零件慢慢變，等於每格都換數字：重算限成半秒一次。
- 浪收平的地方跟沒有浪的水面接不起來，從高處看有一圈亮邊：遠處的水面本來就會變粗糙，`clearWaterNodes` 給了 `waves` 卻只看浪的粗糙度。改成浪只會加上去（`water`）。
