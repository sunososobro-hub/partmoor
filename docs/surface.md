# 模型的表面（`src/world/surface/`）

零件：`detail`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 近看才出現的細節（`detail`，WebGPU）

模型貼圖的像素不夠、又不適合再多鋪幾次時，疊一層細節：樹皮、木紋、石粒、金屬刷痕、粉牆。只改明暗、法線、粗糙度，平均亮度和色調不變。要 three.js r183 以上（r183、r188 跑過；更舊的會提醒，`createDetailPicture` 回 `null`，畫面照舊）、`WebGPURenderer`，含它的 WebGL 2 後備。**貼圖重鋪就修得好的不要用這個**，那樣不花執行時間；地面用 [`concrete` 的近景](land.md#近景立體concreteclose選配)。

```js
const { detail } = detailNodes(TSL), picture = createDetailPicture(THREE, { size: 弱手機 ? 256 : 512, quick: 手機, kinds: ['bark', 'wood', 'stone'] });   // 整款遊戲一張
const d = detail({ picture, kind: 'bark', color: materialColor, normal: materialNormal, roughness: materialRoughness,   // 後三個從 three/tsl 來
  metres: detailMetres(mesh), base: { uv: uv(), size: [2048, 2048] }, strength: step(uv().x, .25) }, { quality: 手機 ? 'low' : 'high' });
material.colorNode = d.color; material.normalNode = d.normal; material.roughnessNode = d.roughness;                     // MeshStandardNodeMaterial
```

- **不開等於原樣**：`quality: 'off'`、`strength: 0` 或沒給 `picture`，回傳的就是你給的節點，著色器逐字相同。
- **貼在哪裡**：預設從物件自己的三個軸投影，單位公尺，`grain` 是木紋、樹皮走的軸（預設 `y`）。有好的 UV 給 `uv` 和 `uvMetres`（UV 走 1 是幾公尺）。不用世界座標，所以轉、搖、彎、邊走邊放大都不滑。
- **`metres`**：模型頂點一單位是幾公尺。壓過的 GLB（quantize）頂點是小整數，大小在節點上，**一定要給** `detailMetres(mesh)`；它只在叫的時候讀一次。同一個材質給好幾種大小的模型用，就給節點，例如 `TSL.userData('detailMetres', 'vec3')`。好幾樣東西的頂點先併在一起的，用 `place`、`facing` 給各自原本的座標和法線。
- **什麼時候出現**：螢幕一格在表面上比 `fade[0]`（2 公釐）細就全開，比 `fade[1]`（6 公釐）粗就沒有；畫面高 1080、視角 50 度大約是 2.3 到 7 公尺。再給 `base`（自己那張圖的 UV 和大小）或 `texels`（每公尺幾個像素）：自己的圖在螢幕上夠清楚就不疊，照最糊的方向算。沒有的地方在 `if` 外面，不讀圖，顏色逐位元照舊。
- **一張圖大家用**：五層 `bark` `wood` `stone` `metal` `wall`，載入時現算，不下載；顯示記憶體一層 1.4 MB（512）或 .35 MB（256）。用不到的別放進 `kinds`。要換成自己畫的圖給 `image`（格式在 `src/world/surface/detail/picture.js` 檔頭：128 是「沒有」，R 明暗、G 和 B 坡度、A 高低）。
- **同一個網格有兩種表面**（樹皮和樹葉共用圖集）：`strength` 給節點，不要的地方 0；`layer` 也可以是節點。
- **參數**：`DETAIL`（品質、兩段淡出）和 `DETAIL.kinds`（每種的 `size` 一張圖幾公尺、`shade` 明暗、`bump` 凹凸、`rough` 粗糙度）都能蓋過，數字或節點都行。

### 成本

- 讀圖：電腦一次，兩個投影面交界的地方兩次；手機和給了 `uv` 的一律一次；看不到的地方零次。不多一次繪製。
- 著色器：每個材質一支，換 `quality`、`kind`、`grain` 是另一支；關閉時不多。想讓好幾種共用一支：`layer`、`size`、`shade`、`bump`、`rough` 都給 uniform。
- 算那張圖（這台機器，五層 512）約 1 到 1.4 秒，256 約四分之一：只留用得到的 `kinds`，放在載入畫面裡做。
- 每格毫秒（**軟體繪圖，只能互相比；真手機、真顯示卡未實測**），離表面 .7 公尺、東西占大半畫面，沒有／`high`／`low`：

| | 樹幹 | 木頭 | 石頭 |
|---|---|---|---|
| WebGL 2 1000×600 | 154／212／188 | 138／162／158 | 121／154／142 |
| WebGL 2 390×844 | 100／138／117 | 67／79／75 | 71／88／79 |
| WebGL 2 844×390 | 83／108／96 | 83／96／92 | 62／75／71 |
| WebGPU 1000×600 | 410／690／563 | 287／414／359 | 313／431／348 |
| WebGPU 390×844 | 272／488／386 | 138／196／172 | 183／258／206 |
| WebGPU 844×390 | 191／321／260 | 172／247／216 | 154／210／170 |

走到 8 公尺外（不讀圖，只剩算淡出）：十二組裡十一組跟沒有差 −7% 到 12%，樹幹在 WebGL 2 1000×600 那組多 21%（79／96），量測本身一格會跳好幾毫秒；WebGPU 只量了 1000×600。

左：沒有，中：電腦（`high`），右：手機（`low`）。離表面 .7 公尺，樹幹、長椅、石頭都是 meshmoor 的模型：![近看細節](../demo/detail-compare.jpg) 手機直拿、橫拿，各是沒有和有（`low`）：![手機](../demo/detail-phone.jpg) 示範頁 `demo/detail.html`，`?sway` 看搖動和轉動時滑不滑。

## 用現成還是自己寫（2027-01）

- three.js 自己有 `triplanarTexture`、`bumpMap`（TSL）：前者固定讀三次、讀不了分層的圖、不會淡出；後者要讀三次高低才算得出坡度。這裡坡度先存在圖裡，最多讀兩次；把坡度變成法線的算法跟 `bumpMap` 同一個（Mikkelsen 2010）。
- `concrete` 的顆粒圖（`createConcreteGrit`）沒有共用：那張是碎石和四種柔和雜訊，平均不是「沒有」，直接疊會改整體亮度，也沒有樹皮和木紋；它又是 Apache-2.0 的衍生圖。共用的是做法：一張分層的圖、螢幕一格多寬決定淡出、讀圖放在 `if` 裡。
- 跟整套 PBR 貼圖的取樣（#110 的候選）接得起來：它回傳的 `color`、`normal`、`roughness` 直接交給這裡。

為什麼這樣做：

- 多淡看「離鏡頭多遠」而不是螢幕微分：後者在斜面和三角形邊會跳。
- 手機只讀一次，兩個投影面交界不硬切，讓細節在那裡淡掉。
- 每一層平均剛好是 128（沒有），不然一走近整個模型就變亮或變暗（`test/detail.test.js`）。
- 用世界座標貼，樹一搖花紋就在樹幹上游：`test/detail.mjs` 有一組故意用世界座標的對照，確定測試抓得到。

## 已經踩過的坑

- 細節圖裡有大塊樹皮、長條裂紋，一重複就看得出來，還會像蟲爬：細節圖只留細的，寬的起伏先扣掉，大的形狀留給模型自己的圖。
- three.js r180 的 WebGPU 讀分層圖時，給了坡度就漏掉第幾層，著色器編不過；r183 起正常。
- 軟體繪圖的 WebGPU 在一片 400 公尺的大三角形上，插出來的座標一格一格跳，鏡頭慢慢移畫面卻不動：測閃爍的地板要小、要分段，不然測試等於沒測。
