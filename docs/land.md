# 地、草、林、水、成批的東西（`src/world/land/`）

零件：`ground` `grass` `forest` `grime` `concrete` `water` `batch` `shoal` `underwaterview` `cables` `imprint`

[總表](../README.md)・[我要做什麼、用哪個](../PARTS.md)

## 批次（`batch`）

範例和模型庫、批次寫在同一段：[perf.md 的「模型、批次、室內燈光」](perf.md#模型批次室內燈光)。

## 水、草、地面

```js
const water = Partmoor.createWater(THREE, { size: [200, 40], at: [0, 0, -14], flow: [.8, 0], bank: .14, depth: (x, z) => 0 - groundHeight(x, z) });
water.ring(0, rock.x, rock.z, .5); water.colors({ sky: day.horizon }); water.update(dt);
// 可選：createWater 的 sunGlint: { direction: [0,.25,-1], color: '#fff2cf', strength: 1, gloss: 180 }
// direction 為水面朝太陽的方向；可隨日夜更新 water.uniforms.uSunDir.value.copy(toSun).normalize()。
// 流動水面（WebGPURenderer，r180 以上；和上面的 createWater 是兩條路，互不影響）。在 Fn() 裡用；picture 是可重複的波紋貼圖（紅綠 = 坡度，waveNoise 可以現做）：
const stream = Partmoor.flowWaterNodes(TSL, Partmoor.groundNodes(TSL));
const s = stream.surface({ picture, at: TSL.positionWorld.xz, time, flow, slope, shore });   // flow：vec2 流向，長度 0 靜水、0.5 以上是河；shore：離岸公尺，小於 0 丟掉
// s.color、s.roughness、s.normal（世界座標、y 朝上）接到自己的材質；離岸很遠的大片水面用 stream.openSea({ picture, at, time })。數字在 Partmoor.FLOW_WATER，第二個參數可改。
// 比較清楚好看的一種：picture 換成 rippleNoise(256)，另外給水面到鏡頭的向量和天空色；光要加到材質的 emissive。顏色和數字在 Partmoor.CLEAR_WATER：
const c = Partmoor.clearWaterNodes(TSL).surface({ picture, at, time, toEye: TSL.cameraPosition.sub(TSL.positionWorld), sky: { horizon, zenith }, flow, slope, shore }, { deep: '#152f3a' });   // c.color、c.light、c.roughness、c.normal、c.foam
// 可選 waves：會起伏的海（seawaves，docs/sea.md）的 waves() 回傳值，倒影和亮暗跟著浪走、浪尖變白；不給就是平的水面，跟以前一模一樣。
// 拍岸的浪（surf，docs/sea.md）的 waves() 還多給 lather、glow、through：泡沫照它的畫、浪頭透光、淺水看得到底。這時多回傳的 c.opacity 會小於 1，材質要開 transparent；其他情況 opacity 都是 1。
// 不給 sunGlint 時舊 shader 不變；手機可不開。使用既有波浪法線，不增加貼圖或繪製次數。
const grass = Partmoor.createGrass(THREE, { height: groundHeight, density: (x, z) => onPath(x, z) ? 0 : 1 }); grass.update(dt, camera); grass.setAmount(.4);
Partmoor.createGrass(THREE, { TSL, geometry, tall: .3, scale: (x, z) => 1, dryness: (x, z) => 0, origin: [x0, z0] });   // WebGPURenderer（r180 以上，THREE 是 three/webgpu）；很大的地圖用 origin，搬原點叫 setOrigin(x, z)；setWalker(x, y, z) 把腳邊的草撥開
Partmoor.createGrass(THREE, { TSL, ready: (x0, z0, x1, z1) => tileVersion(x0, z0), cull: true });   // 地圖一塊一塊到的：還沒到回 false，之後回一個數字，數字變了那一格重長、舊的留到新的好；cull：鏡頭後面和遠處看不到的不送顯示卡，畫面一樣、三角形約剩三到六成
Partmoor.mixGround(landMaterial, { map: concrete, height: null, size: 3, baseSize: 2 });   // 原本的 map 上再混一層；amount 可以自己寫 GLSL
Partmoor.layerGround(landMaterial, { lines: 'float big = groundNoise(at / 17.);', layers: [{ map: soil, normal: soilN, size: 3 }, { map: gravel, size: 2, amount: 'smoothstep(.5, .7, big)', tint: [1, .95, .9] }] });   // 由下往上；材質自己有 map 就留在最底（路面），土只蓋邊緣
// 不用 three.js：把 Partmoor.GROUND_GLSL 貼進自己的著色器，裡面有 groundNoise、groundBlend、groundTexture、groundTwoSizes、groundTilt、groundYard
const { groundPlace, groundTexture, groundYard, paintLine } = Partmoor.groundNodes(TSL);   // WebGPURenderer（r180 以上）；數字和 GLSL 版一樣。在 Fn() 裡用：
const place = groundPlace(positionWorld.xz.toVar()), yard = groundYard(place.at, .5, place.pixel), stone = groundTexture(map, null, place, 3);   // 陣列貼圖把 null 換成第幾層
// 可選：水泥伸縮縫由遊戲決定。size 縫距公尺、dark 縫多深（0..1）、gaps 縫有多少長度斷掉（0..1）、cracks 幾成的水泥板有一道裂縫（0..1）、shade 板和板的深淺差
const joints = { size: 3.6, dark: .25, gaps: .35, cracks: .15, shade: .04 };      // 不給第四個參數：3.6 公尺、.4、不斷、沒裂縫，畫面和以前一樣
const laid = groundYard(place.at, .5, place.pixel, joints);   // groundSoil 用 profile.joints 傳同一組
// GLSL 版：groundYard(at, share, pixel, vec4(size, dark, gaps, cracks), shade)。給了第四個參數，板的深淺就沿著縫換（舊畫法是在板中間換）。
// 遊戲要在縫裡種草：縫在 size 的整數倍；斷掉的地方照同一個雜訊算（src/world/land/ground/glsl.js 的 groundYard）。
const white = paintLine(toMiddle.abs(), .075, place.pixel);   // 離線中間幾公尺、半寬、一個像素幾公尺
// 可選：雪的比例 0..1，海拔、坡度、像素尺度、雪線與過渡寬度、兩種斑塊尺寸、露岩斜度及比例由遊戲給。
const { groundSnow } = Partmoor.groundNodes(TSL);
const snow = groundSnow(place.at, elevation, slope, place.pixel, snowLine, edgeWidth, patchSize, detailSize, steepStart, steepEnd, rockShare);
color.assign(mix(color, snowColor, snow)); // 雪色由遊戲決定；GLSL 版 groundSnow 的參數相同
// 通用山地覆蓋：在 Fn() 內，以已存在的地表明暗 mixedCoarse 和遊戲地理資料作輸入。
const profile = {
  heightRange: [1000, 2200], raggedHeight: 320, slopeRange: [.25, .7],
  distanceRange: [250, 650], usageRange: [.02, .15], patchSize: [160, 240], patchOffset: 7,
  gentleColors: [[.32, .24, .18], [.47, .39, .31]], steepColors: [[.2, .22, .24], [.38, .4, .42]],
  brightnessRange: [.6, 1.4], brightnessMix: .5,
};
const mountain = Partmoor.groundAlpine(TSL, {at: relativeXZ, height: elevation, slope, distance, usage, coarse: mixedCoarse}, profile);
color.assign(mix(color, mountain.color, mountain.amount));
forestCover.mulAssign(mountain.amount.oneMinus());
// CPU 點地材質查詢：相同 profile，at 是數字 [x,z]，其他數字輸入也照 shader。
const share = Partmoor.groundAlpineShare({at: [x, z], height: h, slope: rise, distance: away, usage: built}, profile);
const { wallGrime, groundGrime } = Partmoor.grimeNodes(TSL, Partmoor.groundNodes(TSL));   // 雜訊從 ground 來。一樣在 Fn() 裡用，乘在還是 sRGB 的顏色上：
color.mulAssign(wallGrime(vec2(alongInWindows, upInFloors), dirty.mul(glass.mul(.7).oneMinus()), { footHeight: .32, streak: .5, color: [.68, .64, .57] }));   // 不給第三個就是預設（GRIME.wall）；strength 0 是乾淨
color.mulAssign(groundGrime(place.at, .8, { size: 1.5 }));   // 公尺
```

高地的明暗塑形可另外使用 `groundRelief(TSL, {slope, sun, height, distance}, profile)`。坡度是世界 x/z 的升高／水平距離，sun 是朝向太陽的單位向量；profile 由遊戲提供 `heightRange`、`distanceRange`、`daylightRange`、`contrast`、`maxShade`、`maxLight`。若地形頂點本來就有坡度，在頂點計算並插值，將回傳值乘到最終線性漫反射顏色（建成區可再淡出）。平地、正午直射、近距離及夜間回到 1；不查新貼圖、不改幾何或覆蓋率，不是真正的遠山投影。

外海大浪的樣子（白沫、浪谷明暗、浪頭透光）是 `offshore`，要搭 `seawaves`：[sea.md](sea.md#外海的樣子白沫明暗顏色streaks-加-offshore)。

### 山溪的白水（`clearWaterNodes` 可選，tin-apocalypse#1508）

`slope` 大於 0 的水預設是整片均勻的白點，看不出往哪流。`look` 給 `rapids: 1` 就換成順著河岸彎的白線：陡的地方多、平緩處是清水，中間和岸邊（`rapidBank` 公尺內的碎沫）不一樣，跟著 `flow` 往下游走，走一走會斷。

- `rapidSlopes`：從多陡開始有、多陡時最多。單位跟 `slope` 一樣，遊戲給的是坡度就填坡度，給的是開根號就填開根號。
- `rapidWidth` 一條線多寬、`rapidLength` 帶著它擺動和扯斷的大波紋多長，公尺。
- 靠 `shore`（離岸幾公尺）認出沿河的方向，所以 `shore` 要準；兩岸中間的最深處線會對稱，大波紋會把它打散。
- 多讀 3 次貼圖，只在給了的時候。預設 0：程式碼不進 shader，畫面逐點不變。

### 石頭邊的泡沫、倒映岸上的東西（`clearWaterNodes` 可選）

```js
const water = Partmoor.clearWaterNodes(TSL), { depth, behind } = water.drawnBefore(THREE, renderer);   // 整個遊戲做一次，所有水面共用
const c = water.surface({ …原本的, depth, behind }, { contact: 1, steps: 16 });                          // 水面材質 transparent = true，在不透明的東西之後畫
```

- **只要泡沫**：只給 `depth`（每格多複製一次深度）。**也要倒影**：兩個都給（多複製深度和顏色各一次）。都不給就和 0.35.0 一模一樣。各自關掉：`contact: 0`、`steps: 0`（寫死的數字才會整段拿掉、也不複製）。
- 泡沫：`contactSize` 幾公尺寬，`contactReads` 是兩側和背面多讀幾次深度，0 只剩正面、最省。看的是水後面的東西夠不夠陡，平的河床和緩坡沙灘（約 1:6 以下）不會多一圈。55 公尺外不畫。
- 倒影：`steps` 每個像素最多走幾步（可給 uniform），`reach` 看多遠，`thick` 東西當成多厚，`shatter` 波紋把倒影打多碎。只照得到**畫面上看得到的**：鏡頭後面、被擋住、畫面外的平順退回天空色。沒有第二台相機。
- `toEye` 要是真的公尺數，鏡頭要是透視的；不支援對數深度。遊戲先畫到自己的畫布、深度格式又和 renderer 不同時，用第三個參數講清楚：`drawnBefore(THREE, renderer, { float: true, stencil: true })`。反向深度或模板深度在 r188 試過；r180 只有一般深度，而且 WebGL 2 上自己的畫布要開反鋸齒。
- 每格時間（軟體繪圖，只能互相比）：1000×600 WebGL 2：關 150、泡沫 160、倒影 8 步 213、16 步 257、兩樣 260 毫秒；WebGPU：368、481、564、629、667；390×844 直拿 WebGL 2：關 83、泡沫 90、倒影 16 步 150；844×390 橫拿：93、103、173。**真手機未實測**，手機先關著，量過再開。
- 看 `demo/clearwater.html`（按鈕可各自開關，左下有每格時間）。左邊關、右邊開：![前後](../demo/clearwater-before-after.jpg) 手機直拿：![直拿](../demo/clearwater-portrait.jpg) 手機橫拿：![橫拿](../demo/clearwater-landscape.jpg)

## 魚群和魟魚（WebGPU）

```js
const fish = Partmoor.createShoal(THREE, TSL, { model: gltf.scene, count: 120, at: [0, -2, 0], range: [8, 5], speed: 1, flee: { radius: 2.5 }, between: [-6, -.3] });
const rays = Partmoor.createManta(THREE, TSL, { model: rayScene, count: 2, at: [0, -3, -10], range: [14, 10] });
scene.add(fish.object, rays.object);
fish.update(dt, player.position); rays.update(dt);                 // 每一格一次；沒有要避開的就不給第二個
fish.set({ speed: 1.6 }); fish.setCount(60);                       // 隨時可改；手機弱就少畫
```

- **模型怎麼做**（同 glTF）：鼻子朝 +Z、背朝 +Y、翅膀沿 ±X、單位公尺、原點在身體中間；魟魚翅膀攤平、尾巴朝 -Z。朝別的方向就給 `facing`（繞 Y 的弧度）。
- 翅膀和身體要有夠多的頂點才彎得起來（展示頁的魟魚橫向 24 段）。一種魚做成一個網格就是一次繪製；幾個網格就幾次。
- 中間有硬殼的（海龜用 `createManta`）：`rigid` 是半寬裡從中線算起不彎的比例（例如 `.55`），只有外側的鰭拍動；預設 0，整片軟的。
- `flee.radius` 內的魚會讓開，最近約剩半徑的四分之三；走遠後約 `regroup` 秒聚回來。`between` 是 y 的上下限（海底和水面）。魟魚預設不避，要避就給 `flee`。
- 座標是 `object` 自己的座標；`update` 的點給世界座標。材質、貼圖、霧沿用遊戲模型的；要影子自己在 `object` 的網格上開。所有數字在 `Partmoor.SHOAL_DEFAULTS`、`MANTA_DEFAULTS`。
- 展示：`demo/shoal.html`（臨時形狀；`?gl=1` 走 WebGL 2）。實機幀時間**未實測**。

## 水下（WebGPU）

```js
const under = createUnderwaterView(THREE, TSL, { level: 0, color: [.16, .58, .9], clarity: 1, sun: toSun.toArray(), quality: 弱手機 ? 'low' : 'high', hide: [water.object] });
for (const m of 水底的材質) under.apply(m);     // 光紋；第一次畫之前
under.attach(scene);                            // 霧和背景；遊戲設好自己的 fog、background 之後
scene.add(under.object);                        // 從下面看的水面
under.update(renderer, camera, dt);             // 每格畫之前；回傳 0（水上）到 1
```

- `level` 水面高度、`color` 水色、`clarity` 清澈度（1 = 清澈外海，.3 = 海灣）都能用 `set({...})` 改；晚上把 `light` 調低。光紋用 `causticScale`、`causticStrength`、`causticSpeed`、`causticFade` 調。
- 遊戲自己組霧節點的，不用 `attach`，用 `fogNode(原本的)`、`backgroundNode(原本的)`、`caustics()`（乘在顏色上，水上是 1）。注意：手動掛的背景節點在水上也會畫一次；`attach` 只在水下掛。
- 第一次下水會編水面和背景的著色器，載入畫面裡可以先把眼睛放到水下熱身一次（`warmup`）。
- 不支援舊的 `WebGLRenderer`。水面是一整片：水面上的東西（岸、船身水上部分）從水下看不到，只看到天空。`scene.background` 是圖片時不換（會提醒）。
- 看 `demo/underwaterview.html`。電腦：![電腦](../demo/underwaterview-desktop.jpg) 手機直拿：![直拿](../demo/underwaterview-portrait.jpg) 手機橫拿：![橫拿](../demo/underwaterview-landscape.jpg)

## 踩痕（`imprint`，WebGPU）

```js
const marks = Partmoor.createImprint(THREE, TSL, { quality: 弱手機 ? 'low' : 'high', surfaces: { snow: { ...Partmoor.IMPRINT_SURFACES.snow, heal: 600 }, sand: Partmoor.IMPRINT_SURFACES.sand } });
marks.warmUp(renderer);                                                                    // 載入畫面裡；不叫就是第一腳才建圖、編著色器
marks.stamp({ x, z, width: .11, length: .3, yaw, press: 跑 ? 1.5 : 1, surface: 'snow' });  // 腳落地的那一刻，由遊戲叫
marks.stamp({ x, z, from: 上一格的位置, width: .19, surface: 'sand' });                     // 輪胎、滑雪板、拖行：每格一段，接成一條
marks.update(renderer, dt, player.position);                                               // 每格畫之前
// 材質，在 Fn() 裡。一個材質叫一次 read，結果大家用：
const m = marks.read(positionWorld.xz, { pixel: 一個像素幾公尺, normal: 地面原本的世界法線 });   // m.height 公尺（負 = 凹、正 = 隆起）、m.slope、m.normal、m.packed 0..1
material.normalNode = cameraViewMatrix.mul(vec4(m.normal, 0)).xyz.normalize();
material.positionNode = positionLocal.add(vec3(0, marks.height(positionLocal.xz, 網格一格幾公尺), 0));   // 網格夠細才值得；太粗會自己抹平
```

- **單位和方向**：公尺、秒、弧度；`x`、`z`、`at` 都是場景座標；`yaw` 0 朝 +Z（同 `rotation.y`）；`normal` 是世界座標、y 朝上，傾斜的地面把原本的法線給它就會疊在一起。
- **一種地面一組數字**（`IMPRINT_SURFACES` 是起點，遊戲自己給）：`depth` 用力 1 時壓多深、`most` 最深、`rise` 隆起佔深度幾成、`packed` 壓多實、`heal` 幾秒後剩一半、`soften` 這段時間邊緣糊掉幾公尺、`rough` 邊緣多碎。同一塊裡最多四種，各自照自己的速度恢復；`setSurface(名字, 數字)` 邊玩邊改。
- **壓到多深，不是每次加深**：同一個地方再踩一次一樣深，踩更用力才更深。所以 30 格和 120 格一樣，站著不動也不會越挖越深。
- **範圍**：`high` 40 公尺見方、每點 4 公分、兩張圖共 16.8 MB；`low` 20 公尺、一樣細、4.2 MB。`size`、`texels` 可以自己給。邊緣 7% 到 20% 慢慢淡掉；離開範圍就忘記，再回來是乾淨的。踩在範圍外的不記。
- **關掉**：建立時 `quality: 'off'`，材質裡完全沒有它的程式、不建圖；玩到一半 `set({ on: false })`，圖還給顯示卡，材質只剩一個判斷。
- **沒事就不畫**：沒人踩過時 0 次繪製、0 位元組。有痕跡時，蓋印才畫一次；站著不動，雪約 13 秒、沙約 3 秒畫一次恢復；走動時約每 1.2 公尺（`low` 0.6 公尺）搬一次。
- 大地圖：`origin: [x0, z0]`，搬原點叫 `setOrigin(x, z)`，痕跡留在原地。
- 地面太粗、只靠法線時，用 `hollow(at)`（0 到 1）把坑底壓暗，腳印比較看得出來。
- 數字（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）：1000×600、WebGPU，整片地面：沒這個零件 31 毫秒、`off` 30、開著沒人踩 38、有痕跡 79（讀兩次）。一次寫圖：`high` 180、`low` 48，一次蓋 1 個和 32 個一樣。`update` 沒事做時 0.0006 毫秒。
- 不含：滑雪、雪浪、角色動作、雪和沙的材質本身。
- 看 `demo/imprint.html`（`?ground=snow|sand|mud`、`?way=walk|run|tyre`、`?mesh=coarse`）。走一圈、跑一段、輪胎一道，雪：![雪](../demo/imprint-snow.jpg) 沙：![沙](../demo/imprint-sand.jpg)

## 舊水泥（`concrete`，WebGPU）

哪裡是水泥、用什麼貼圖、多舊、多濕由遊戲決定；這裡只管怎麼畫。不用貼圖、不多一次繪製。

```js
const kit = Partmoor.groundNodes(TSL), { concreteFloor, concreteWall } = Partmoor.concreteNodes(TSL, kit);   // 在 Fn() 裡、If() 外面用：
const place = kit.groundPlace(positionWorld.xz.toVar());
const f = concreteFloor({ at: place.at, pixel: place.pixel, wetness }, { stain: .6, worn: .4, seam: 0, turn: 碼頭的方向 });   // 第二個參數：跟 Partmoor.CONCRETE.floor 不一樣的才寫
color.mulAssign(f.color); roughness.assign(f.roughness); bump.mulAssign(f.water.oneMinus());                 // 積水的地方，貼圖自己的凹凸要平掉
const w = concreteWall({ at: vec2(沿牆幾公尺, 高度), pixel, wetness, above: 離水面或牆腳幾公尺, below: 離牆頂幾公尺 }, { mossHeight: 1.1, formHeight: 1.2 });
```

- **回傳**：`color` 乘在顏色上（可能比 1 大一點；預設色給還是 sRGB 的貼圖乘，跟 `grime` 一樣）、`roughness`（乾的時候是多少用 `roughness` 傳進來）、`slope`（每公尺升多少，`relief` 給了才有：法線的 x、z 各減掉它）、地面的 `water`、牆的 `moss`（都是 0 到 1）。
- **每一層一個強度，寫死 0 就整段不進著色器**（可以給 uniform，但那樣一定會算）。數字、顏色、公尺全部可改，`Partmoor.CONCRETE` 只是起點：

| 地面 | 是什麼 | 一起調的 |
|---|---|---|
| `tone` | 大片深淺和細顆粒 | `toneSize` |
| `stain` | 水漬，邊緣不規則；另有少數小灘 | `stainColor` `stainSize` `stainShare`（大約占幾成地）`stainEdge`（邊多軟：預設 .035 是一條清楚的線，.3 看不到線）`stainStretch`（順著 `turn` 拉長幾倍，像往一邊排水的地） |
| `ring` `salt` | 水漬乾掉的邊線；邊上的白色鹽漬 | `saltColor` |
| `worn` | 磨白的長痕 | `wornColor` `wornSize` |
| `patch` | 後來補的水泥塊，有新有舊 | `patchColor` `patchEvery`（幾公尺一格）`patchShare`（幾成的格子有） |
| `seam` | 填過的縫和裂縫 | `seamColor` `seamWidth` `seamEvery` `seamGaps`（斷掉幾成）`seamCracks`（幾成的板有） |
| `open` | 填料掉了的那幾段縫：一條深色細線。跟 `concreteClose` 一起用時給 1，走遠了開著的縫才不會不見；預設 0 | `gap` `gapColor`（跟 `CONCRETE.close` 給一樣的） |
| `puddle` | 低處積水 | `puddleColor` `puddleEdge` `standing` `waterRoughness` |

| 牆 | 是什麼 | 一起調的 |
|---|---|---|
| `tone` | 深淺 | `toneSize` |
| `streak` | 黑水痕：一道一道，寬度上下差不多、越往下越淡，多數細、少數寬，成群也有空段。有給 `below`：大多從牆頂、有些從牆頂下面一點、電腦上還有從模板線（照 `formHeight`，`form` 是 0 也算）滲出來的；不給：整面牆忽有忽無 | `streakColor` `streakWidth`（一道大約占多寬，實際的痕跡更細）`streakLength`（最長大約幾公尺；矮牆給牆高的八成就不會到牆腳）`streakShare`（多密） |
| `moss` | 水線、牆腳的青苔，最靠水的一段接近黑 | `mossColor` `mossDeep` `mossHeight` `mossRagged` |
| `form` | 模板的水平線、板和板的深淺 | `formColor` `formHeight` `formWidth` `formLine` |

- **積水和濕路面同一條算式、同一個 `wetness`**（0 到 1，`weatherstate` 的那個）：`wetness - (1 - 多低) × .65` 大於 0 就開始積，越低越先。多低：遊戲知道就給 `low`（0 到 1），不給就積在有水漬的地方（水漬就是乾掉的積水）。整片濕了變暗的比例是 `wetDark`。`wetness` 不給或寫死 0，濕的部分不進著色器；晴天也要有幾灘，給 `standing`（例如 .3）。積水要看起來亮，場景要有 `environment` 可以照。
- **`pixel` 一定要給**（`groundPlace` 有）：比一個像素細的會淡成平均值，不給遠處會閃。
- **手機**：`quality: 'low'` 每一層少算幾種大小；再省就把 `ring`、`salt`、`seam`、`relief` 給 0。
- `turn` 是弧度，縫、補塊、磨痕朝哪；弧形碼頭可以改給沿著岸邊的 `at`。
- 每格時間（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**），整個畫面、濕度 .6，以前的畫法／`low`／`high`：1000×600 WebGPU 近 553、715、876，遠 486、617、758，牆 243、354、390 毫秒；1000×600 WebGL 2 近 175、212、249，遠 158、187、214，牆 129、160、173；390×844 直拿近 86、120、120；844×390 橫拿近 102、121、140。`low` 只開 `tone`、`stain`、`puddle` 跟以前的畫法差不多：1000×600 近 175、直拿 87、橫拿 102。單開一層（1000×600 WebGL 2、`high`，比全關多幾毫秒）：`tone` 11、`stain` 28、`ring` 20、`salt` 26、`puddle` 22（這四個共用同一塊形狀，一起開不會相加）、`worn` 12、`patch` 4、`seam` 12；牆 `tone` 13、`streak` 17、`moss` 20、`form` 10。繪製次數一樣。0.71.0 的黑水痕（4 公尺海堤占滿畫面，改前／改後）：1000×600 WebGL 2 `high` 166／166、`low` 149／149，直拿 88／88，橫拿 94／94；WebGPU `high` 1271／1280，`low` 直拿 540／527、橫拿 609／612。
- 看 `demo/concrete.html`（`?view=near|far|wall|top|sea|seafar|low|lowfar`、`?look=old|high|low`、`?wet=.6`、`?only=stain,ring`）。左邊是以前的畫法（`groundYard` 加 `groundGrime`，牆只有貼圖）、右邊是這個，上到下：近、遠、牆。![新舊](../demo/concrete-before-after.jpg) 濕了以後：![濕](../demo/concrete-wet.jpg) 手機直拿、橫拿（`low`）：![直拿](../demo/concrete-portrait.jpg) ![橫拿](../demo/concrete-landscape.jpg)
- 水漬的邊和方向、遠處開著的縫（0.76.0，遊戲裡拍的，兩張都開 `open`）：![水漬](../demo/concrete-stains.jpg)
- 黑水痕 0.71.0 改過形狀（參數不變、預設畫面會變）：4 公尺海堤近、遠，1 公尺矮牆近、遠：![黑水痕](../demo/concrete-streaks.jpg) 手機橫拿、直拿（`low`）：![手機](../demo/concrete-streaks-phone.jpg)

### 整面牆的潮濕舊色（`concreteWall` 的 `damp`，選配）

老牆不是哪裡髒就黑哪裡，是整面養出一層暗橄欖色，曬得到太陽的地方淺而偏暖。哪裡深由一條規則算，海堤、碼頭直牆、擋土牆、水溝壁都用同一套，只換「有多潮」。不給 `damp`（或寫死 0、或 `patina: 0`）就不進著色器，逐字不變。

```js
const w = concreteWall({ at, pixel, wetness, above, below, damp: .9, facing: 牆面朝外的世界法線 }, { sunSide: [0, 1] });   // 其他參數照舊
```

- **`damp`**：0 到 1，這面牆待的地方有多潮。起點：海堤、碼頭直牆 .9，水溝壁 .8，擋土牆 .7。.5 以下背光面是灰綠相間的一塊一塊，內陸乾的牆先看過再開，或不給。可以給 uniform，降到 0 就完全沒有。
- **朝向二選一**：`facing` 給世界法線，配 `sunSide`（太陽大多在哪一邊，世界的 x、z；北半球就是南方，預設 +z 是南）；或自己算好給 `sunny`（0 背光、1 整天曬）。朝東朝西算曬得到一半以上，往後仰的斜面多曬一點。兩個都不給當 .5。
- **`above`、`below`** 就是原本那兩個：越靠水越深（`patinaReach` 公尺內），牆頂被風和太陽弄乾（`patinaTop` 公尺內）。
- 一起調的：`patina` 強度、`patinaColor` 薄的地方、`patinaDeep` 最潮的地方、`patinaDry` 曬白的地方、`patinaSize` 一塊深色大約幾公尺。回傳多一個 `film`（0 到 1，這裡有多少舊色）。
- 是乘上去的：模板線、黑水痕跟牆的對比不變；青苔本來就深，只吃四成。`wetness`（下雨）再乘在最外面，兩個是不同的東西。
- 手機（`low`）每像素多兩次雜訊，邊緣比較軟；`high` 多六次。
- 量到的（示範頁、WebGL 2、`damp` .9，畫面亮度除以旁邊曬得到的舊水泥地，前／後）：4 公尺海堤背光面 .61／.44、端面 .66／.60、向陽面 .76／.80；1 公尺矮牆端面 .70／.74。同一塊端面上有黑水痕，所以比矮牆深。
- 每格時間（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**），牆占大半畫面，不開／開，毫秒：手機版（`low`）WebGL 2 直拿 73／77、橫拿 77／81，WebGPU 直拿 377／394、橫拿 473／476；電腦版（`high`）1000×600 WebGPU 1028／1059，WebGL 2 171／195（多一成四；另一個鏡頭 202／208）。手機版八組都在 −2% 到 6% 之間。繪製次數、貼圖都不變。
- 左改前、右改後，上到下：4 公尺海堤向陽、背光、端面、遠，1 公尺矮牆向陽、背光、端面、遠：![潮濕舊色](../demo/concrete-patina.jpg) 手機橫拿、直拿（`low`）：![手機](../demo/concrete-patina-phone.jpg) 示範頁 `?view=blocksun|blockback|blockend|blockfar|kerbsun|kerbback|kerbend|kerbfar`，`?damp=0` 是改前。

### 近景立體（`concreteClose`，選配）

鏡頭附近的水泥：開著的縫有深度、積土；填過的縫微微凹下去；板邊崩掉、露出石子；有的板缺一角、有裂縫；板和板差幾公釐；表面有石子和砂的起伏。走遠淡回上面那套。不呼叫就不進著色器，畫面不變。

```js
const grit = Partmoor.createConcreteGrit(THREE, { size: 弱手機 ? 256 : 512 });          // 整款遊戲一張，執行期算，不下載
const same = { turn, seamEvery: [6, 7.5], seamGaps: .35, seamCracks: .3 };               // 縫的位置兩邊要一樣
const close = concreteClose({ ...place, grit, view: cameraPosition.sub(positionWorld).normalize(), sun: 朝太陽的單位向量 }, { quality, ...same });
const here = { ...place, at: close.at };                                                 // 貼圖和風化都照這個位置畫
const f = concreteFloor({ at: here.at, pixel: here.pixel, wetness, close }, { quality, ...same, stain: .6 });
color.mulAssign(f.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));                 // lit：縫裡曬不曬得到；能只乘在太陽光上更好
```

- **其他照舊**：`f.color`、`f.roughness`、`f.slope`、`f.water` 已經含近景。法線和積水用的是同一個高低：水先積在縫、崩邊、缺角裡，再來才是原本的低處；板和板的高低差不影響積水（不然走近才整板淹水）。
- **數字在 `Partmoor.CONCRETE.close`**：`grain`（石子，`bare` 露出幾成、`stoneColor`、`grainSize`）、`gap` `gapDepth` `gapColor`（沒填料的縫：半寬、深、裡面的土）、`chip` `chipDepth`（崩邊）、`step`（板和板最多差幾公尺）、`corner` `cornerDrop`（幾成的板缺角、陷多深）、`crack`、`shade`（縫裡多暗）、`drain`（低 1 公尺等於多濕多少）。`grain`、`chip`、`step`、`corner`、`crack` 寫死 0 就不進著色器。
- **哪裡開始淡**：`fade: [.006, .024]`，一個像素蓋住 6 公釐時全開、24 公釐時沒有。1080p、站著看大約是 3.5 到 7 公尺；解析度越低越近。
- **只是畫的**：地面網格還是平的，東西的腳底最多比看到的板面高 `step`（預設 1 公分）；在意就把 `step`、`cornerDrop` 調小。
- **`at` 離原點不要超過 4 公里左右**：再遠，32 位元小數放不下公釐，石子會糊成一格一格。大地圖給減掉一個整數位移的座標。
- **手機**：`quality: 'low'` 不往視線方向找（縫不會遮住自己）、沒有縫裡的影子、少一層砂。更省就不要呼叫。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀圖次數（每個像素）：`high` 一般 4 次、縫邊 14 公分內和裂縫旁最多 18 次；`low` 3 次和 5 次。顯示卡記憶體 512 那張 2.8 MB、256 的 .7 MB，多一張貼圖，繪製次數不變；產生一次約 150、40 毫秒（電腦），放在載入時做。每格毫秒，沒有／有近景，「近」是整個畫面都在近景範圍（最壞），「走路」是站著往前看：

| | WebGL 2 近 | WebGL 2 走路 | WebGPU 近 | WebGPU 走路 |
|---|---|---|---|---|
| 1000×600 `high` | 350／450 | 333／383 | 1124／1858 | 1667／1954 |
| 1000×600 `low` | 267／333 | 283／316 | 986／1445 | 1432／1718 |
| 390×844 直拿 `high` | 200／267 | 167／200 | 691／1123 | 674／883 |
| 390×844 直拿 `low` | 150／200 | 134／167 | 562／739 | 556／706 |
| 844×390 橫拿 `high` | 183／267 | 200／217 | 667／1011 | 965／1158 |
| 844×390 橫拿 `low` | 150／200 | 167／200 | 535／750 | 830／950 |
- 看 `demo/concrete-close.html`（`?view=near|low|eye`、`?look=old|high|low`、`?wet=.6`、`?walk`）。左：沒有近景，中：這個，右：GroundsJS 原版。![三格](../demo/concrete-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。濕度 .45 和 1：![濕](../demo/concrete-close-wet.jpg) 手機直拿、橫拿（每對左 `high` 右 `low`）：![直拿](../demo/concrete-close-portrait.jpg) ![橫拿](../demo/concrete-close-landscape.jpg)
- 改寫自 GroundsJS（Apache-2.0）。**它的衍生物，包括 `createConcreteGrit` 算出來的圖，不可以放進 meshmoor（整庫 CC0）。**

### 土的近景（`soilClose`，選配）

鏡頭附近的土：踩實的皮一片片剝落、露出石子、有細裂；鬆土塊有大有小、縫裡暗；乾裂的泥片邊緣翹起、裂縫有深度。三種照比例混，走遠淡回原本的 `groundSoil`／`groundTexture`。不呼叫就不進著色器，畫面不變。跟水泥近景同一套引擎、同一張顆粒圖。

```js
const { soilClose } = Partmoor.soilNodes(TSL, kit);                                      // kit = groundNodes(TSL)；grit 用水泥那一張，不要再做一張
const grown = Partmoor.groundSoilCover(TSL, { ground }, profile, kit);                   // 先問哪裡長草、哪裡踩實；下面整包交給 groundSoil，不會算兩次
const close = soilClose({ ...ground, grit, view: 地面指向鏡頭的單位向量, sun: 朝太陽的單位向量, wetness, grass: grown.cover, pressed: mark.packed, cover: 積雪或鋪面 }, { quality, clods: .3, cracked: .2 });
const { color, bump } = Partmoor.groundSoil(TSL, { ground: { ...ground, at: close.at }, land, grass, usage, grown }, profile, kit);
color.mulAssign(close.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));            // lit：曬不曬得到；能只乘在太陽光上更好
bump 的凹凸.mulAssign(close.water.oneMinus());                                           // 水面是平的
normal = 原本的法線再往 -close.slope 倒；roughness = mix(原本.add(close.roughness), Partmoor.SOIL.waterRoughness, close.water);
```

- **比例**：`clods`（鬆土塊）、`cracked`（乾裂）各 0 到 1，是佔多少地，不是多深；剩下的是踩實的土，`packed` 是它的強度。一塊一塊換，寬 `patch` 公尺。可以給節點（例如 `grown.trodden` 越大 `clods` 越小）。寫死 0 就不進著色器。**用得到幾種就只開幾種**：每多一種，著色器都變長。
- **草**：`grass` 給 1，起伏和裂縫剩 `1 - calm`（兩成）；草葉還是 `grass` 零件的事。
- **踩痕**：`pressed` 給 `imprint` 的 `read(…).packed`，踩到的地方剩一成起伏；坑本身的法線照 `imprint` 自己的接。
- **雪、鋪面、馬路**：`cover` 給蓋住多少，六成以上就完全沒有，位置也不推。要用**沒推過**的 `at` 先算好雪量再給。
- **積水**只看近處的高低（遊戲知道大地形多低就再給 `low`），吃同一個 `wetness`，跟水泥、濕路面同一條算式。整片濕了變暗、遠處的水窪照原本的做法，這裡不管。
- **數字在 `Partmoor.SOIL`**：`clodSize` `clodDepth`（最大的土塊、多深）、`plate` `crackWidth` `crackDepth` `curl`（泥片、裂縫、翹起）、`flake` `craze`（剝落多厚、細裂）、`stones` `grain`。顏色都是倍率，預設調成近處跟遠處一樣亮；改顏色要再看一次遠近會不會差一階。
- **地面網格還是平的**：最高點跟網格一樣高，土塊之間看起來低 `clodDepth`（3.4 公分）。腳和輪子會踩在土塊頂上；看起來懸空就把 `clodDepth` 調小。
- **`at` 離原點不要超過 4 公里左右**，跟水泥近景一樣。
- **手機**：`quality: 'low'` 不往視線方向找、沒有土塊的影子、沒有細裂，坡度直接從算式來、每像素只讀圖 1 到 2 次，泥片只找四片、記兩片。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`（`quick`：讀一次只要一半的量，斜看時稍微軟一點；水泥的手機版也可以用）。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀圖次數（每個像素）：`high` 平的地方 5 次、有土塊或裂縫的最多 20 次；`low` 1 到 2 次。顯示卡記憶體：跟水泥近景共用一張（512 的 2.8 MB、256 的 .7 MB），沒有多的圖、不多一次繪製。每格毫秒，沒有／有近景；「低頭」是整個畫面都是土（最壞），「走路」是站著往前看。比的是只有一片 `groundSoil` 的場景，遊戲裡還有別的東西，比例會更小：

| | 踩實 | 土塊 | 乾裂 | 三種混 |
|---|---|---|---|---|
| 390×844 `low` WebGL 2 低頭 | 118／126 | 118／128 | 119／130 | 117／130 |
| 390×844 `low` WebGL 2 走路 | 116／120 | 116／122 | 116／121 | 115／122 |
| 844×390 `low` WebGL 2 低頭 | 123／132 | 122／134 | 125／136 | 125／137 |
| 844×390 `low` WebGL 2 走路 | 147／151 | 147／149 | 145／149 | 142／147 |
| 390×844 `low` WebGPU 低頭 | 386／426 | 382／421 | 374／414 | 387／438 |
| 390×844 `low` WebGPU 走路 | 424／444 | 428／439 | 439／472 | 423／458 |
| 1000×600 `high` WebGL 2 低頭 | 210／377 | 212／576 | 212／479 | 209／568 |
| 1000×600 `high` WebGL 2 走路 | 241／327 | 237／414 | 245／372 | 241／415 |

  手機單開一種：走路多 1% 到 8%，低頭多 7% 到 11%；三種一起開、WebGPU、低頭時多到 13% 至 18%，**手機請只開踩實加另一種**。電腦版不便宜（最壞 2.7 倍，WebGPU 3.2 倍），先在弱的內顯量過再全開；省一點就把 `craze` 給 0、`fade` 調小。整支地面著色器第一次編譯加畫一張（毫秒，WebGL 2／WebGPU）：沒有近景 51／199、`low` 一種 75／269、`low` 三種 92／290、`high` 踩實 116／364、土塊 171／615、乾裂 164／577、三種 219／822。電腦版要排進預熱。
- 看 `demo/soil-close.html`（`?kind=packed|clods|cracked|mixed`、`?view=near|low|eye`、`?look=old|high|low`、`?wet=.5`、`?grass=.8`、`?marks`、`?snow=.5`、`?walk`）。左：現在的 `groundSoil`，中：這個，右：GroundsJS 原版。![三格](../demo/soil-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。積水、踩痕、薄雪、長草：![一起開](../demo/soil-close-with.jpg) 手機直拿、橫拿（`low`，左邊沒有近景）：![直拿](../demo/soil-close-portrait.jpg) ![橫拿](../demo/soil-close-landscape.jpg)
- 改寫自 GroundsJS（Apache-2.0），規矩跟水泥近景一樣：衍生物不可以放進 meshmoor。

### 沙地、樹林地面的近景（`sandClose`、`woodlandClose`，選配）

沙地：風吹的紋路一片一片、會斷會分岔，背風那面陡而暗、留著重的深色沙，近看有沙粒；靠近水邊變平。樹林地面：樹根隆起（樹皮裂紋、青苔）、兩頭沒入土裡、中間有幾段只剩鼓起的落葉；落葉一堆一堆、有高低，上面一片一片的葉子是畫的，不是模型。走遠淡回原本的貼圖；不呼叫就不進著色器，畫面不變。同一套引擎、同一張顆粒圖。

```js
const { sandClose } = Partmoor.sandNodes(TSL, kit), { woodlandClose } = Partmoor.woodlandNodes(TSL, kit);   // kit = groundNodes(TSL)；grit 用水泥那一張
const state = { ...ground, grit, view: 地面指向鏡頭的單位向量, sun: 朝太陽的單位向量, wetness, pressed: mark.packed, cover: 積雪或鋪面 };   // 跟 soilClose 同名同義，還有 grass、low
const sand = sandClose({ ...state, washed: 離水邊多近 }, { quality, turn: 風向 });           // 之後照 sand.at 讀原本的沙地貼圖，顏色、法線、粗糙度的接法同 soilClose
const wood = woodlandClose(state, { quality, roots: .6, leaves: .75 });
picture = mix(picture, 這張貼圖的平均色, wood.bare);                                       // 只有樹林多這一行：樹皮和整片的葉子底下，不透出貼圖原本的花紋。乘 wood.color 之前做
```

- **紋路的方向**：`turn` 0 時紋路順著 x、陡的那面朝 +z（風往那裡吹）；`turn` 是弧度，繞法同 `concreteClose`。
- **水邊**：`washed`（0 到 1）只把紋路收平。照**離平靜水面多高**給，例如高 0.3 公尺以下是 1、1 公尺以上是 0，邊界加一點雜訊；不要接「這一刻濕不濕」，不然浪一退紋路會冒出來。濕沙的深色、亮、泡沫是 [`surf`](sea.md) 的 `ground`；沒有用 `surf` 的水邊才給 `damp`（0 到 1，變深變實），**兩個不要一起給**。
- **沙地貼圖自己的凹凸**很大一張、近看是糊的，近處收一半比較好看：`n.mulAssign(mix(1, .5, sand.near))`。
- **樹根不知道樹在哪**，到處都可能有，所以預設少、半埋。要像老林就把 `roots` 調到 .9、`rootEvery` 調小；草原或剛種的林給 `roots: 0`。會繞著彎走，不會排成一圈繞著某棵樹。
- **高度**：沙地的最高點跟網格一樣高，溝最多低 `rippleDepth`（1 公分）。樹林的平均高度就是網格，落葉堆上下各 `litter` 的一半（1.5 公分），樹根**高出網格**最多約 4 公分：腳踩在上面會陷進去一點，在意就把 `rootHeight` 調小。
- **積水**：沙在紋路的溝裡、樹林在落葉堆之間，樹根露在水面上；濕度約 .4 起。`pressed`、`grass`、`cover` 的意思跟土一樣。
- **數字**在 `Partmoor.SAND`：`ripples`（幾成的地有紋路）`patch`（一片多寬）`rippleSize` `rippleDepth`（間距、深淺）、`crestColor` `troughColor` `heavyColor`、`mottle`（大片深淺）、`grain`；在 `Partmoor.WOODLAND`：`roots`（多寡，也就是露出多少）`rootWidth` `rootHeight` `rootEvery`（粗、高、多疏）`thin`（橫著走的細根）`rootColor` `barkDark` `moss` `mossColor`、`litter` `litterSize`（落葉堆多高、多寬）、`leaves` `leafSize` `leafColor` `leafDark`。顏色都是倍率。強度寫死 0 就不進著色器。
- **手機**（`quality: 'low'`）：不往視線方向找、沒有影子；沙少一層貝殼碎屑；樹林沒有細根，葉子一層。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`。
- `at` 離原點不要超過 4 公里左右，跟水泥近景一樣。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。比的「沒有」：沙地是貼圖、法線加 `groundGrime`，樹林是遊戲現在的畫法（先畫一次 `groundSoil` 再蓋落葉）。讀圖次數（每個像素）：沙 `high` 3 次、`low` 0 到 1 次；樹林 `high` 一般十來次、最多 21 次，`low` 1 到 2 次。顯示卡記憶體：沒有多的圖（共用那張，512 的 2.8 MB、256 的 .7 MB），不多一次繪製。每格毫秒，沒有／有近景；「低頭」是整個畫面都是（最壞），「走路」是站著往前看：

| | 沙地低頭 | 沙地走路 | 樹林低頭 | 樹林走路 |
|---|---|---|---|---|
| 390×844 直拿 `low` WebGL 2 | 62／66 | 50／52 | 120／130 | 94／99 |
| 844×390 橫拿 `low` WebGL 2 | 64／69 | 61／62 | 125／136 | 110／115 |
| 390×844 直拿 `low` WebGPU | 329／351 | 364／360 | 576／583 | 586／617 |
| 844×390 橫拿 `low` WebGPU | 305／320 | 502／534 | 615／647 | 850／886 |
| 1000×600 `high` WebGL 2 | 122／187 | 101／136 | 210／436 | 192／322 |
| 1000×600 `high` WebGPU | 523／788 | 856／1048 | 989／2073 | 1444／2162 |

  手機多 −1% 到 9%。螢幕密、真的用兩倍解析度畫的手機，沙粒看得到就會畫，低頭時沙地會到一成一；超過就把 `grain` 給 0。電腦的樹林最壞是 2.1 倍：要省先關 `thin`，再把 `leaves` 給 0。第一次編譯加畫一張（毫秒，沒有／`low`／`high`）：沙 WebGL 2 55／84／115、WebGPU 157／347／472；樹林 WebGL 2 198／147／259（第一個數字含上傳貼圖）、WebGPU 553／589／1124。電腦版要排進預熱。
- 看 `demo/sand-close.html`（`?kind=sand|shore|wood`、`?view=near|low|eye`、`?look=old|high|low`、`?wet=.5`、`?marks`、`?snow=.5`、`?walk`）。左：現在的貼圖，中：這個，右：GroundsJS 原版。![三格](../demo/sand-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。水邊、積水、踩痕：![一起開](../demo/sand-close-with.jpg) 手機直拿、橫拿（`low`，左邊沒有近景）：![手機](../demo/sand-close-phone.jpg)
### 碎石和道碴的近景（`gravelClose`，選配）

鏡頭附近的碎石：一顆一顆、有大有小、互相疊，石頭之間有影子；預設是圓的碎石，給 `BALLAST` 是有稜角的道碴。稀的地方石頭一顆顆沉下去，露出底下的土（用 `soilClose`）。走遠淡回原本的碎石貼圖。不呼叫就不進著色器，畫面不變。跟水泥、土同一套引擎、同一張顆粒圖。

```js
const { gravelClose } = Partmoor.gravelNodes(TSL, kit);                                  // kit = groundNodes(TSL)；grit 用水泥那一張，不要再做一張
const close = gravelClose({ ...ground, grit, view: 地面指向鏡頭的單位向量, sun: 朝太陽的單位向量, wetness, cover: 積雪或鋪面 }, { quality });   // 道碴：{ ...Partmoor.BALLAST, quality }
const here = { ...ground, at: close.at, dx: close.dx, dy: close.dy };                    // 貼圖照這三個讀：近處只剩平均的顏色，畫在貼圖上的石頭不會跟現算的疊在一起
color = 碎石貼圖(here); If(close.near.lessThan(.7), () => { n.assign(碎石貼圖的凹凸(here)); });   // 近處石頭自己有坡度，凹凸不用讀；手機靠這個把時間省回來
// 給了 share 才要這行：露土的地方換成土的貼圖，位置用 { ...ground, at: close.at }；兩種貼圖各放在 If() 裡，只讀看得到的
color.assign(mix(color, 土的貼圖, close.bare));
color.mulAssign(close.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));
normal = 原本的法線再往 -close.slope 倒；roughness = mix(原本.add(close.roughness), Partmoor.GRAVEL.waterRoughness, close.water);
```

- **兩個樣子**：`GRAVEL` 是全部的數字，`BALLAST` 只有跟它不一樣的那幾個。`broken` 是 `true` 或 `false`，不能是 uniform；其他都可以。
- **幾成是石頭**：`share` 0 到 1，可以給節點；寬 `patch` 公尺一塊一塊。寫死 1（預設）就沒有土，也不進著色器。小於 1 時 `bare` 在遠處也有值（一塊塊的土），不然走近時地面會換顏色；遊戲自己已經有碎石和土的分布，就把它當 `share` 給進來、`patch` 調小。
- **露出來的土**：`soil` 給跟 `SOIL` 不一樣的數字，`earth` 是它的強度；0 就只有平的土，不進著色器。
- **積水**只在石頭之間，石頭頂露出來：`soak` 是濕度有幾成留得住（其他的流下去了）。要整片淹掉就給 `low`。
- **草、踩痕、雪**：`grass`、`pressed`、`cover` 跟土一樣。碎石踩了不會平，只剩四成起伏。
- **其他數字**：`size` `depth`（大石頭的間距、從最高的頂到底）、`small`（縫裡的小石頭）、`tones` `warm` `cold`（最深和最淡、兩種色調）、`gap`（縫裡多暗）、`soften`（貼圖糊成多寬的平均）。顏色是倍率，平均是 1。
- **地面網格還是平的**：最高的石頭頂跟網格一樣高，石頭之間看起來最多低 `depth`（碎石 1.8 公分、道碴 3.1 公分）。腳看起來懸空就調小。`at` 離原點不要超過 4 公里左右。
- **手機**：`quality: 'low'` 不往視線方向找、沒有影子；每像素現算四顆石頭、讀顆粒圖 1 次（有石頭的地方讀石頭的顆粒，沒有的讀小石頭）。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`。**手機請用 `share: 1`**；真的要露土就加 `earth: 0`。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀顆粒圖（每個像素）：`high` 6 次，露土的地方再多 5 次上下；`low` 1 次。顯示卡記憶體：跟水泥近景共用一張（512 的 2.8 MB、256 的 .7 MB），沒有多的圖、不多一次繪製。每格毫秒，沒有／有近景；「低頭」是整個畫面都是碎石（最壞），「走路」是站著往前看。比的是只有一片地的場景（兩種貼圖加鋪面的髒）：

| | 碎石 | 道碴 |
|---|---|---|
| 390×844 `low` WebGL 2 低頭 | 67／72 | 67／72 |
| 390×844 `low` WebGL 2 走路 | 52／53 | 52／55 |
| 844×390 `low` WebGL 2 低頭 | 72／73 | 72／73 |
| 844×390 `low` WebGL 2 走路 | 58／62 | 58／63 |
| 390×844 `low` WebGPU 低頭 | 263／240 | 259／232 |
| 390×844 `low` WebGPU 走路 | 252／267 | 254／259 |
| 1000×600 `high` WebGL 2 低頭 | 123／300 | 123／347 |
| 1000×600 `high` WebGL 2 走路 | 103／173 | 103／207 |
| 1000×600 `high` WebGPU 低頭 | 463／1057 | 470／1177 |
| 1000×600 `high` WebGPU 走路 | 617／944 | 600／1167 |

  手機：低頭多 2% 到 9%（WebGPU 反而少一成，因為近處少讀貼圖的凹凸；沒照上面那樣放進 `If()` 的話會多兩成上下），走路 2% 到 9%。有露土的（`share: .5`，跟兩種貼圖混的地比）：`earth: 0` 多 11% 到 14%，連土的起伏一起多兩成，所以手機請用 `share: 1`。電腦版不便宜（最壞 2.8 倍，走路 1.5 到 2 倍），先在弱的內顯量過；省一點就把 `fade` 調小、`small` 給 0，或電腦也用 `low`。整支地面著色器第一次編譯加畫一張（毫秒，WebGL 2／WebGPU）：沒有近景 190／640、`low` 240／680、`high` 碎石 470／1540、道碴 540／1870、有露土 580／2150。電腦版要排進預熱。
- 看 `demo/gravel-close.html`（`?kind=gravel|ballast|sparse`、`?view=near|low|eye`、`?look=old|high|low`、`?wet=.5`、`?grass=.8`、`?marks`、`?snow=.45`、`?walk`）。左：現在的貼圖，中：這個，右：GroundsJS 原版。![三格](../demo/gravel-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。積水、腳印、薄雪、露土：![一起開](../demo/gravel-close-with.jpg) 手機直拿、橫拿（`low`，左邊沒有近景）：![直拿](../demo/gravel-close-portrait.jpg) ![橫拿](../demo/gravel-close-landscape.jpg)
### 農田和車痕的近景（`fieldClose`、`trackClose`，選配）

鏡頭附近的田：一條一條的犁溝或平頂的畦，溝頂有土塊、溝底細而濕；沙土路：兩條壓實的車痕，邊上堆起鬆土，中間鬆。它們只決定「底下的形狀」，土塊、石子、積水、踩痕、遠近淡出全部是 `soilClose` 那一份。走遠淡回遊戲原本的貼圖。不呼叫就不進著色器。

```js
const { fieldClose, trackClose } = Partmoor.fieldNodes(TSL, kit);                        // kit、grit、view、sun 跟 soilClose 一樣
// run：這一點在田裡的公尺座標，x 橫過條（0 在土壟頂），y 順著條。從貼圖座標換算，近景的條就跟貼圖的條在同一個地方
const run = vec2(uv.x.mul(幾條).sub(最高處在第幾條).mul(spacing), uv.y.mul(一張貼圖幾公尺));
const close = fieldClose({ ...ground, run, grit, view, sun, wetness, grass, pressed, cover }, { quality, spacing, depth, bed, drills, drillDepth });
const color = 田的貼圖(close.run 換回 uv);                                                // 梯度（dFdx、dFdy）用推之前的 uv 先算好
color.mulAssign(close.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));
貼圖法線.mulAssign(close.near.oneMinus());                                               // 貼圖自己的條紋法線近處收掉，不然起伏算兩次；near 是 1 的地方可以連讀都不讀
normal = 再往 -close.slope 倒；roughness = mix(原本.add(close.roughness), Partmoor.SOIL.waterRoughness, close.water);
// 路：run.x 是離路中間幾公尺（uv.x 0 到 1 就是 uv.x.sub(.5).mul(路寬)），run.y 順著路
const track = trackClose({ ...ground, run, grit, view, sun, wetness }, { quality, gauge: 1.5 });
```

- **方向不用給**：從 `run` 和 `at` 在螢幕上怎麼變自己算。兩個要同一個手性（左右不能翻），鏡射了就把 `run.y` 變號。`at` 離原點很遠時 `dx`、`dy` 用相對鏡頭的位置算再給。沒有貼圖座標就不給 `run`，改給 `turn`（弧度）：條垂直於 `at` 轉 `turn` 之後的 x。
- **數字在 `Partmoor.FIELD`、`Partmoor.TRACK`**，沒列的照 `SOIL`。田：`spacing`（條距）、`depth`（溝深）、`bed`（0 是波浪，.8 是平頂加窄溝）、`drills` `drillDepth`（一條上再犁幾道小溝；寫死 0 就不進著色器）、`ragged`（犁得多不整齊）。路：`gauge`（兩條車痕中間到中間）、`rut` `rutDepth`（寬、深）、`rim`（邊上堆多高）、`wander`（左右晃多少）。
- **條距不要小於 15 公分左右**：`fade` 預設淡到一個像素 5 公分，再密就剩不到三個像素一條，會有摩爾紋；要更密就把 `fade` 調小。
- **作物**：這裡只管土。貼圖上綠的地方給 `grass`（.6 左右），土塊收平一點。
- **水**：先積在犁溝和車痕，再來才是土塊之間；`drain` 比土小，溝深，不然一點雨就淹過土壟。
- **地面網格還是平的**：最高點跟網格一樣高，溝底看起來低 `depth` 加 `drillDepth`；腳站在溝裡會懸空那麼多，在意就調淺。
- **手機**：`quality: 'low'` 每個像素只讀 1 次圖（土塊是那張圖的石子放大），沒有視線搜尋和影子。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀圖次數：電腦每像素最多 20 次左右，手機 1 次。顯示卡記憶體：跟水泥、土共用一張，沒有多的。每格毫秒，沒有／有近景；「低頭」整個畫面都是地（最壞），「走路」站著往前看：

| | 農田甲 | 農田乙 | 沙土路 |
|---|---|---|---|
| 390×844 `low` WebGL 2 低頭 | 111／121 | 119／122 | 115／127 |
| 390×844 `low` WebGL 2 走路 | 99／105 | 103／109 | 107／114 |
| 844×390 `low` WebGL 2 低頭 | 130／140 | 130／140 | 130／143 |
| 844×390 `low` WebGL 2 走路 | 143／149 | 143／149 | 148／155 |
| 390×844 `low` WebGPU 低頭 | 423／419 | 416／411 | 408／429 |
| 390×844 `low` WebGPU 走路 | 480／499 | 478／492 | 485／506 |
| 1000×600 `high` WebGL 2 低頭 | 228／758 | 228／749 | 231／742 |
| 1000×600 `high` WebGL 2 走路 | 242／531 | 241／521 | 244／512 |
| 1000×600 `high` WebGPU 走路 | 沒量 | 1125／2472 | 1105／2442 |

  手機多一成以內。**電腦版不便宜**（走路約 2.2 倍，低頭整片都是田 3.3 倍；比的是只有一張貼圖的地面，遊戲裡比例會小）：先在弱的內顯量過；要省就 `drills: 0`、`fade` 調小，或直接用 `low`。第一次編譯加畫一張（毫秒，WebGL 2）：沒有近景 130 到 250、`low` 190 到 360、`high` 約 1180；WebGPU `high` 約 2800。電腦版要排進預熱。
- 看 `demo/field-close.html`（`?kind=a|b|c|track`、`?view=near|low|eye`、`?look=old|high|low`、`?wet=.5`、`?marks`、`?turn=.3`、`?walk`）。左：遊戲現在的貼圖，中：這個，右：GroundsJS 原版。![三格](../demo/field-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。積水、踩痕、三種田：![一起開](../demo/field-close-with.jpg) 手機直拿、橫拿（`low`，左邊沒有近景）：![直拿](../demo/field-close-portrait.jpg) ![橫拿](../demo/field-close-landscape.jpg)

### 路磚和石板的近景（`pavingClose`，選配）

鏡頭附近的鋪面：磚縫有深度、裡面有沙土；一塊高一塊低、微微傾斜；有的缺角（露出沙）、有的崩邊；石面有細顆粒。走遠淡回遊戲原本的貼圖。不呼叫就不進著色器，畫面不變。跟水泥、土的近景同一套引擎、同一張顆粒圖。

```js
const { pavingClose } = Partmoor.pavingNodes(TSL, kit);                                  // kit = groundNodes(TSL)；grit 用水泥那一張
const stones = 10;                                                                       // 貼圖一張橫直各幾塊磚
const gx = dFdx(uv), gy = dFdy(uv);                                                      // 先算好：位置推過以後再算會在磚縫邊出現亮線
const close = pavingClose({ ...ground, tile: uv.mul(stones), grit, view: 地面指向鏡頭的單位向量, sun: 朝太陽的單位向量, wetness, cover: 積雪 }, { quality, size: [.16, .16] });
const place = close.tile.div(stones), read = map => texture(map, place).grad(gx, gy);    // 貼圖改讀這裡
color.mulAssign(close.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));            // lit：曬不曬得到；能只乘在太陽光上更好
貼圖的法線.xy.mulAssign(close.near.oneMinus());                                           // 近處的縫已經有高低，貼圖自己畫的斜邊要收掉
normal = 再往 -close.slope 倒；roughness = mix(原本.add(close.roughness), Partmoor.PAVING.waterRoughness, close.water);
```

- **磚縫對齊貼圖**：`tile` 是「第幾塊」，整數的地方就是縫。貼圖是整齊方格就一定對得上，走遠淡回貼圖時縫不會跳。貼圖沿路轉向、翻面都可以，方向自己從前後像素算；遊戲知道方向就給 `tileWay`（`tile` 第一個數往哪邊長大），離原點遠的時候比較穩。不給 `tile` 就照 `at`、`turn`、`size` 自己排。
- **貼圖不是整齊方格**（人字鋪、不規則石板）就不要用這個，兩邊的縫會疊在一起。
- **數字在 `Partmoor.PAVING`**：`gap` `gapDepth` `bevel`（縫的半寬、深、磚肩）、`sand`（縫裡的沙多滿）、`step`（一塊比一塊最多高多少，也管傾斜）、`uneven`（縫寬窄不一）、`crown`（石頂多圓，小石塊用）、`corner` `cornerSize`（幾成缺角、多大）、`chip` `chipSize` `chipDepth`（崩邊）、`tone`（一塊一塊深淺差多少）。`step`、`corner`、`chip`、`uneven`、`crown`、`grain`、`tone` 寫死 0 就不進著色器。
- **顏色是倍率**：`gapColor` 乘在貼圖畫了縫的地方（貼圖的縫本來就暗，所以接近 1）；`pitColor` 乘在貼圖畫的是磚面、其實已經缺掉的地方。換貼圖要看這兩個。
- **石板、小石塊**的建議數字在 `demo/paving-close.html` 的 `KINDS`。小石塊（一塊石板再切 4×6 顆）要配有同樣縫的貼圖：拿大石板的貼圖來切，走遠會從小石塊變回大石板。
- **積水**先積在縫和缺角裡，濕度約 .45 起；很濕時最低的幾塊磚上有一灘。雪或落葉給 `cover`，六成以上就完全沒有。踩痕、草不影響磚。
- **地面網格還是平的**：最高的磚跟網格一樣高，最低的低 `step`（9 公釐），腳看起來懸空就調小。**`at` 離原點不要超過 4 公里左右**。
- **手機**：`quality: 'low'` 不往視線方向找、沒有縫裡的影子、沒有崩邊，只在縫邊讀一次圖。缺的是哪幾個角跟電腦版不一樣。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀圖次數（每個像素）：`high` 石面中間 4 次、縫邊 7 次；`low` 縫邊 1 次、石面 0 次。顯示卡記憶體：跟水泥近景共用一張（512 的 2.8 MB、256 的 .7 MB），沒有多的圖、不多一次繪製。每格毫秒，沒有／有近景；「沒有」照遊戲的畫法（顏色、法線、粗糙度三張圖加髒污）；「低頭」是整個畫面都是磚（最壞），「走路」是站著往前看：

| | 路磚低頭 | 路磚走路 | 石板低頭 | 石板走路 |
|---|---|---|---|---|
| 390×844 `low` WebGL 2 | 57／62 | 53／57 | 56／57 | 52／54 |
| 844×390 `low` WebGL 2 | 63／66 | 66／67 | 55／58 | 68／70 |
| 390×844 `low` WebGPU | 194／210 | 201／212 | 189／202 | 195／208 |
| 844×390 `low` WebGPU | 208／215 | 271／272 | 195／208 | 251／257 |
| 1000×600 `high` WebGL 2 | 103／217 | 107／149 | 93／177 | 104／147 |
| 1000×600 `high` WebGPU | 368／838 | 419／652 | 325／702 | 471／829 |

  手機多 1% 到 9%。電腦版不便宜（低頭 1.9 到 2.3 倍，走路 1.4 到 1.8 倍），先在弱的內顯量過；省一點就把 `fade` 調小。整支地面著色器第一次編譯加畫一張（毫秒，WebGL 2／WebGPU）：沒有近景 58／227、`low` 77／252、`high` 138／420。電腦版要排進預熱。
- 看 `demo/paving-close.html`（`?kind=pavers|slabs|setts`、`?view=near|low|eye`、`?look=old|high|low`、`?wet=.6`、`?snow=.5`、`?turned=.7`、`?walk`）。左：遊戲現在的貼圖，中：這個，右：GroundsJS 原版。![三格](../demo/paving-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。積水、貼圖轉向、薄雪：![一起開](../demo/paving-close-with.jpg) 手機直拿、橫拿（`low`，左邊或上面沒有近景）：![直拿](../demo/paving-close-portrait.jpg) ![橫拿](../demo/paving-close-landscape.jpg)
- 改寫自 GroundsJS（Apache-2.0），規矩跟水泥近景一樣：衍生物不可以放進 meshmoor。

### 柏油的近景（`asphaltClose`，選配）

鏡頭附近的柏油：輪子常壓的地方龜裂，碎片高低不一、再裂成小塊；坑洞有斜壁、底下露出級配石子，坑邊也裂開；補丁比路面高一點或陷下去，邊上一條封邊；石子一顆顆，輪跡上比較平。路面漆跟著裂開，坑裡沒有漆。走遠淡回遊戲原本的柏油。不呼叫就不進著色器，畫面不變。跟水泥、土的近景同一套引擎、同一張顆粒圖。

```js
const { asphaltClose } = Partmoor.asphaltNodes(TSL, kit);                                // kit = groundNodes(TSL)；grit 用水泥那一張
const close = asphaltClose({ ...ground, grit, view: 地面指向鏡頭的單位向量, sun: 朝太陽的單位向量, wetness, cover: 積雪, road: vec2(離左邊幾公尺, 沿路幾公尺), seed: 這條街的號碼 }, { quality, lane: 3 });
const here = { ...ground, at: close.at };                                                // 顆粒貼圖照這個位置讀
color.mulAssign(close.color); color.mulAssign(mix(1, close.lit, 晴天 * .75));            // lit：曬不曬得到；能只乘在太陽光上更好
漆的位置用 close.road 算，強度.mulAssign(close.paint);                                   // 標線跟著裂、不浮在洞上
貼圖的凹凸.mulAssign(close.water.oneMinus()); normal = 再往 -close.slope 倒；roughness = mix(原本.add(close.roughness), Partmoor.ASPHALT.waterRoughness, close.water);
```

- **沿路走**：給 `road` 就照車道（`lane` 公尺寬）排坑洞和補丁，輪跡離車道中線 `wheel` 公尺；彎路也對，方向自己從前後像素算。停車場、空地不給 `road`，坑洞和補丁照 `at`、`turn` 散開，沒有輪跡。
- **跟遊戲自己的舊化一起開，不畫兩次**（給了哪個，這裡就不再自己排哪個）：
  - `track`：輪跡 0 到 1。
  - `tired`：哪裡龜裂，0 到 1。遊戲自己畫的那些裂紋在 `tired` 大於 0 的地方乘 `close.near.oneMinus()`，走近換成這裡有深度的，走遠換回來。
  - `mend: { edge, way, fresh }`：離補丁邊幾公尺（裡面是負的）、往哪邊變大（單位向量，跟 `road` 同一個座標）、多新。顏色和柏油膏仍由遊戲畫，這裡只加高低。
  - 坑洞遊戲沒有，這裡排；走遠還看得到一塊深色（`far`），不會走到跟前才冒出來。
- **另外畫的漆**（斑馬線、紅線是另一片網格）：同一組 `at`、`seed`、`look` 再呼叫一次，只用 `paint`；那片網格也要有同樣的 `road`，坑洞才會在同一個地方。拿不到 `road` 就先不要接，不然裂的地方對不上。
- **比例**：`cracked`（佔多少地）、`holes`（幾成的格子有坑，一格長 `holeEvery` 公尺、寬一個車道）、`mends`（同上，`mendEvery`）。寫死 0 就不進著色器。
- **其他數字在 `Partmoor.ASPHALT`**：`plate` `crackWidth` `crackDepth` `sink`（碎片多大、半條縫多寬、多深、碎片最多陷多少）、`fine`（小裂）、`holeSize` `holeDepth`（最大的坑半寬、最深）、`mendStep` `seal`（補丁高低、封邊半寬）、`polish`（輪子把石子磨平幾成）、`flakes`（漆掉多少）。顏色都是倍率，預設調成近處跟遠處一樣亮（平均差 3% 內）。
- **積水**先積在坑洞，再來是裂縫，濕度約 .2 起，最深的先有；輪跡的水膜、整片濕了變暗照遊戲原本的，兩邊的水取大的。遊戲知道哪裡低就給 `low`。
- **地面網格還是平的**：坑洞看起來最深 `holeDepth`（5 公分），腳和輪子會踩在原本的高度；看起來懸空就把 `holeDepth`、`holes` 調小。**`at` 離原點不要超過 4 公里左右**。草和踩痕不影響柏油。
- **手機**：`quality: 'low'` 不往視線方向找、沒有小裂和影子；好好的路面直接用遊戲的貼圖，只有破的地方才讀圖。坑洞的位置跟電腦版一樣，龜裂的位置不一樣（給 `tired` 就一樣）。建議 `mends: 0`、不給 `mend`，補丁留給遊戲畫。圖用 `createConcreteGrit(THREE, { size: 256, quick: true })`。
- **代價**（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**）。讀圖次數（每個像素）：`high` 好的路面 6 次、裂縫和坑邊最多約 28 次；`low` 好的路面 0 次、破的地方 1 次、坑底 2 次。顯示卡記憶體：跟水泥近景共用一張（512 的 2.8 MB、256 的 .7 MB），沒有多的圖、不多一次繪製。每格毫秒，沒有／有近景；「沒有」是 tin-apocalypse 現在的柏油（含它的舊化）；「低頭」是 .95 公尺高往下看、整個畫面都是路，「對著坑」是站著低頭正對一個坑：

| | 低頭 | 走路 | 對著坑 |
|---|---|---|---|
| 390×844 `low` WebGL 2 | 149／150 | 100／103 | 153／167 |
| 844×390 `low` WebGL 2 | 141／148 | 112／116 | 146／156 |
| 1000×600 `high` WebGL 2 | 328／520 | 244／354 | 321／562 |

  WebGPU 量的時候機器忽快忽慢，改比同一輪的前後兩張：手機直拿多 6% 到 9%，橫拿 6% 到 13%（量三次，同一個鏡頭 5% 到 13% 都出現過）；電腦版走路多四成、低頭六成、對著坑 1.3 倍。電腦版不便宜，先在弱的內顯量過；省一點就把 `fine` 給 0、`fade` 調小。著色器第一次編譯加畫一張，比沒有近景多（毫秒，WebGL 2／WebGPU）：`low` 約 30／150，`high` 約 950／1300。**電腦版一定要排進預熱。**
- 看 `demo/asphalt-close.html`（`?view=near|low|eye`、`?look=old|high|low`、`?wet=.5`、`?cover=.5`、`?bend`、`?yard`、`?x=` `?z=`、`?walk`；`?wear=網址` 接遊戲自己的舊化）。左：遊戲現在的柏油，中：加上這個，右：GroundsJS 原版。![三格](../demo/asphalt-close-compare.jpg) 右欄由 GroundsJS 的程式算出（© 2026 [Max Liebscher](https://github.com/maxliebscher/GroundsJS)），未裁切。積水、補丁、彎路、停車場、被蓋住：![一起開](../demo/asphalt-close-with.jpg) 手機直拿、橫拿（`low`）：![直拿](../demo/asphalt-close-portrait.jpg) ![橫拿](../demo/asphalt-close-landscape.jpg)
- 改寫自 GroundsJS（Apache-2.0），規矩跟水泥近景一樣：衍生物不可以放進 meshmoor。

### 怎麼加一種新地面（近景）

引擎只有一份，`src/world/land/concrete/closeup.js`：往視線方向找高低、自我遮蔽、坡度、讀顆粒圖、遠處淡出、被蓋住就收掉。一種地面只寫一個配方檔，回答「這一點低多少、是什麼顏色」。照著 `soil.js` 抄最快。

1. **開檔** `src/world/land/concrete/<地面>.js`，匯出 `<大寫>`（數字）和 `<地面>Nodes(TSL, { groundHash })`（回傳 `{ <地面>Close }`），在 `src/world/land/concrete.js` 各加一行 `export { … } from`。為什麼在 `concrete/` 裡：零件不能互相引入，`src/base/` 不准碰 TSL，所以引擎只能待在一個零件裡，用它的都住同一個資料夾。
2. **寫配方**：

```js
const ground = closeUp(TSL);
const gravelClose = (place, look = {}) => { const o = { ...GRAVEL, ...look }; return ground(place, o, ({ at, run, pixel, read, size, back, high }) => {
  const uv = at.div(size).toVar();                                   // 這個像素只算一次的東西放這裡：哪裡多哪裡少、縫往哪走
  const below = q => ({ down: 離這個像素 q 公尺的地方，比最高點低幾公尺 }); // 高的版本每個像素最多叫 14 次（給了 `rough` 就是 4 次細的、9 次粗的）：裡面越少越好
  return { below, deepest: 最深幾公尺, shadeDepth: 影子找多深,
    paint({ moved, here, deep, color, slope, roughness }) { color.mulAssign(…); return { open: 縫裡 0 到 1, low: deep }; } };   // 顏色是倍率，平均要是 1
}); };
```

   - `o` 一定要有 `quality` `turn` `fade` `grainSize` `drain` `shade`（引擎會讀）。`fade` 照最大的那個形狀定：形狀小於三四個像素就要淡完。
   - 大部分是平的地面（柏油、磚面）給 `close`（哪裡才需要找）和 `flat`（其他地方一步到位），省很多。
   - **手機版**在 `high` 是 false 時換一個 `below`：只會被叫一次，連坡度 `rise` 一起回傳；圖用 `quickRead()`。目標：讀圖 3 次以內、每格不多一成。
   - 有東西高出網格（樹根）：給 `lift`，最高點比網格高幾公尺；可以一個像素一個值，附近沒有的地方給小一點，找得更細（`woodland.js`）。
   - 找的時候不用看小東西：另外給一個粗的 `rough` 和步數 `steps`，最後一步才用 `below`。
   - 鬆土塊：`lumps.js` 的 `lumpsOf(TSL, groundHash)` 給一個 `soilLumps(p)`，一個單位一坨，回傳 `vec3`：多高（0 到約 .36）、往 x 和 y 各多陡。位置除以最大土塊多寬再問，回來的高度乘回去；疊兩三種大小才像土（`soil.js`）。
   - 一樣是土、只是底下有形狀（溝、車痕、土堆）：不要另寫配方，給 `soilClose` 第三個參數，一個回傳「這裡低多少、多鬆、什麼顏色」的函式（`field.js`）。
   - 裂縫、磚縫這種線：在配方裡算一次最近的幾塊，`below` 裡只做加減（`plates.js`、`close.js` 的 `seamLines`），不要每次重找。
   - 裂片：`plates.js` 的 `const { plates, plateHere, gapOf } = platesOf(TSL, groundHash)`（龜裂、乾泥、不規則石板）。長度以「片」計：公尺先除以一片多寬，`edge` 再乘回來。`plates(p, 哪裡要)` 每個像素問一次，回傳 `q => ({ edge, number })`：離最近的裂縫多遠、第幾片（0 到 1），`below` 裡隨便叫。`plateHere(p)` 是手機版，只答這一點，放在 `If()` 裡。`gapOf(半個像素)(edge 公尺, 半條縫寬)`：縫開多少，0 到 1。
   - 積水用 `water.js` 的 `poolsOf(TSL)`：配方最後一行 `return poolOver(close, place, o)`，吃 `wetness`、`low` 和 `puddle` `puddleEdge` `puddleColor`，不要另寫算式。
   - 兩三種樣子一塊一塊混：`share.js` 的 `shareOf(TSL)`，`share(要佔幾成, 雜訊)` 回傳 0 到 1；給 .25 就是四分之一的地。
   - `place.cover` 引擎會處理；草、踩痕要不要收平由配方決定。
   - 一塊一塊的板（路磚、石板）：高低、傾斜、缺角用 `slabs.js` 的 `slabsOf(TSL, groundHash, line, every, { step, corner })`，在配方裡叫一次。`line` 是最近的縫交叉點的編號，`every` 是板的長寬（公尺）；它給最近四塊：`share(p)`（離交叉點 `p` 公尺的地方歸哪塊）、`down(p, w)`（低多少）、`rise(() => w)`（斜多少）、`broken` 和 `fault(a, w, at, more)`（缺的那一角，離斷線幾公尺；角有多大用 `at`、`more` 給，預設是水泥大板的 14 到 43 公分）。`step`、`corner` 寫死 0 就不進著色器。水泥也吃這一份。
3. **圖不要再做**：全部共用 `createConcreteGrit` 那一張（第 0 層石子：多淡、坡度 x、坡度 y、高；第 1 層四種柔和雜訊）。用不同倍率、轉個角度讀，看起來就不一樣。柔和雜訊四格的平均是 .54 .47 .54 .51，不是 .5。
4. **名字**：同一個資料夾的檔打包時併成一個，檔案最外層的名字（函式、`const`）不可以跟別的檔重複；有 `setLayout` 的函式名字也一樣，而且照 `groundHash` 存起來只做一份（看 `lumps.js`）。
5. **不要動到別人**：改 `closeup.js` 之後水泥的著色器文字要逐字一樣，`test/soilclose.mjs` 會比；自己的新功能用選配的欄位加，別的配方不給就不產生程式。
6. **授權**：改寫 GroundsJS 的檔，檔頭照 `soil.js` 五樣都要（來源、版權、SPDX、改自哪個檔哪個 commit、改了什麼），`NOTICE` 那一段補檔名和它的來源檔，`README.md`「授權」補檔名。`npm test` 會抓漏。
7. **測試**：抄 `test/soilclose.mjs`：遠處和被蓋住時完全不變、近處平均一樣亮（差 3% 內）、坡度跟深度一致、水在低處而且平、寫死 0 就不進著色器、走動時沒有哪一段特別閃、`dist/` 一樣。在 `test/run.mjs` 的 `TESTS` 加名字和秒數。公開的名字變了跑 `node test/same.mjs --write`。
8. **先出三格比較**（現在／改寫後／原版，同鏡頭同光線，近和斜），自己打開看過再往下做。

## 雪的表面（`ground` 的 `snowNodes`、`addSnowLight`，WebGPU）

積多少、積在哪由外面給（0 到 1：`groundSnow`、mapmoor 的積雪量、遊戲自己算的都行），這裡只管看起來像雪。

```js
const look = { quality: 弱手機 ? 'low' : 'high', windFrom: 270 };                 // 其他數字在 Partmoor.SNOW_LOOK
const amount = property('float'), pixel = property('float');                     // TSL 的 property：顏色那段算好，受光那段接著用
material.colorNode = Fn(() => {
  const at = positionWorld.xz.toVar(); pixel.assign(fwidth(at).length());        // 一個像素蓋住幾公尺
  const s = Partmoor.snowNodes(TSL, look).surface({ at, amount: 積雪量, pixel, normal: 地形的世界法線 });
  amount.assign(s.amount); rough.assign(mix(地面粗糙度, s.roughness, s.amount)); facing.assign(mix(地面法線, s.normal, s.amount).normalize());
  return vec4(mix(地面顏色, s.color, s.amount), 1);
})();
Partmoor.addSnowLight(THREE, TSL, material, { amount, pixel, ...look });          // 第一次畫之前，一個材質一次
```

- **`surface`** 回傳 `amount`、`color`、`roughness`、`normal`（世界座標、y 朝上），照 `amount` 混到地面上。`at` 公尺；`pixel` 一定要給，比它細的紋路會淡掉，不給遠處會閃。`hollow`（可選，0 到 1）是背風的程度，越大越鬆越白。
- **`addSnowLight`** 管受光：明暗交界柔和偏藍、陰影偏藍、逆光透光、細碎閃光。每盞燈各算各的、帶自己的影子，所以陰影裡不會閃；月光、車燈也有效。要 `MeshStandardNodeMaterial` 或 `MeshPhysicalNodeMaterial`（r180 以上），認不得就保持原樣並提醒。
- `amount` 給節點時，沒有雪的像素每盞燈只多一次比較，所以整張地圖可以共用一個材質。
- 自己算光的材質不用 `addSnowLight`，直接叫 `snowNodes(…).shine({ at, pixel, normal, toSun, toEye })`，得到 `body`（乘反照率和光色）、`spark`（乘光色）；影子要自己乘。
- **`quality: 'low'`**：只有顏色、藍陰影、粗糙度，著色器裡沒有紋路和閃光的程式。
- `windFrom` 是風**從哪來**，正北 0、順時針（跟 `seawaves` 一樣）；`north` 是遊戲的 [x, z] 哪邊是北，預設 `[0, -1]`。這兩個和 `quality`、`drift` 只能寫死，其他數字可以給 uniform。
- `fresh`、`packed`（鬆雪、吹實的雪）用**你混色時的色彩空間**，預設值是線性的；先用 sRGB 混、最後才轉的遊戲要給 sRGB 的數字。`shade`、`deep` 一律線性。
- `ragged`（0 到 1，預設 0）：積雪量在中間的地方碎成一塊一塊，不是一片灰；0 和 1 的地方不變，遠處回到平均。`relief: 0` 關掉紋路、`sparkle: 0` 關閃光、`through: 0` 關透光。
- 已經有自己的 `groundNoise`、`groundHash` 的著色器，把那一套傳進去（`snowNodes` 第三個參數、`addSnowLight` 的 `noises`），同名函式才不會重複。
- 不含：雪線、月份、地形、踩痕（踩痕用 `imprint`，兩個還沒接在一起）。
- **收 tin-apocalypse 富士山的雪**：`{ quality: 'low', fresh: [.89, .905, .925], packed: [.74, .79, .87], drift: [23, 41], tone: .6, windFrom: 270, north: [1, 0] }`，`hollow` 給原本的 `rill + .5`，近處的雪色跟原本逐像素一樣（`test/snow.mjs` 會抓）；一個像素超過約 7 公尺的遠處，原本會閃的斑塊淡成平均色。山溝的形狀、雪線留在遊戲。
- 每格時間（軟體繪圖，只能互相比；**真手機、真顯示卡未實測**），同一個畫面，純白／`low`／`high`：1000×600 WebGPU 621、663、1078 毫秒；1000×600 WebGL 2 213、228、288；390×844 直拿 108、115、143；844×390 橫拿 155、167、202。不多一次繪製、不用貼圖。
- 看 `demo/snow.html`（`?view=front|back|shade|far`、`?look=high|low|plain`、`?amount=.5&ragged=1`）。順光、逆光、陰影：![三種光](../demo/snow-three.jpg) 左純白、右開：![前後](../demo/snow-before-after.jpg) 手機直拿：![直拿](../demo/snow-portrait.jpg) 手機橫拿：![橫拿](../demo/snow-landscape.jpg)

## 纜繩（`cables`，不用 three.js）

```js
const { sagTo, hangCable, cableHeight, hangerPlaces, findAnchor, rodMatrix } = Partmoor;
const sag = sagTo(a[1], b[1], deckTop + 1), bends = hangCable(a, b, sag, 24);      // a、b：兩座塔頂 [x, y, z]，公尺；最低點離橋面 1 公尺
const rods = bends.slice(1).map((p, i) => [bends[i], p, .06]);                      // 主纜一段一根，半徑 6 公分
for (const t of hangerPlaces(length, 2.5)) rods.push([deckAt(t), [xAt(t), cableHeight(a[1], b[1], sag, t), zAt(t)], .015]);
const foot = findAnchor(a, [-dx, -dz], (x, z) => groundHeight(x, z));               // 斜纜往岸上拉，碰到地面為止；地還沒載到回 null，之後再問
rods.forEach(([from, to, radius], i) => rodMatrix(from, to, radius, mesh.instanceMatrix.array, i * 16));   // InstancedMesh，一次畫完
```

- 桿子的模型要站著：y 從 0 到 1、半徑 1（meshmoor `styles/modern/realistic/street/steel_cable.glb` 就是）。
- 座標很大的地圖先減掉原點再給，`Float32Array` 才不會抖。

## 山林

```js
import * as THREE from 'three/webgpu'; import * as TSL from 'three/tsl';                 // r180 以上；renderer 用 WebGPURenderer
const assets = await Partmoor.loadForestPlants(THREE, name => gltf.loadAsync(plantUrl(name)));   // meshmoor nature/forest/<name>.glb，silvergrass 在 nature/
const forest = Partmoor.createForest(THREE, TSL, { area: [-250, -250, 250, 250], assets, height: groundHeight, sun, seed: 7,
  trees: (x, z) => offRoad(x, z) > 5 ? 1 : 0, plants: (x, z) => offRoad(x, z) > 3.5 ? 1 : 0, edge: (x, z) => offRoad(x, z) < 9 ? 1 : 0 });   // edge = 曬得到太陽的路邊：芒草、灌木、野花
scene.add(forest.object); landMesh.material = Partmoor.createForestGround(THREE, TSL, { uniforms: forest.uniforms, cover: forest.coverMap(512), area: [-250, -250, 250, 250], maps: { humus: { c, n }, moss: { c, n } } });
forest.update(dt, camera); forest.setAmount(.6); forest.stats();                                 // 每一幀；手機太卡就少種；三角形數和繪製次數
```

- **沒有邊界的地圖用 `createForestAround`**：不給 `area`，走到哪長到哪，樹種再多也只有兩次繪製（近的一次、遠的照片一次）。`ready(x0, z0, x1, z1)` 說那塊地載好沒有，回傳值變了就重種；座標很大的話給 `origin`，原點搬動時叫 `setOrigin`。影子圖用 `within(公尺)` 只畫近的那幾個。
- **圖片版以外還有樹**（`createForestAround` 的 `distant`，可選）：`distant: true` 或 `FOREST_DISTANT` 的任何一項。同一批樹越遠越稀，每棵一片轉向鏡頭的圖、4 個三角形；看得出是稜線的地方多留一些，山的輪廓才不會光滑。多一次繪製、不多著色器（跟圖片版同一個材質），不丟影子。樹跟近處是同一棵，換的時候溶接，到了自己的距離才沉進畫出來的樹冠裡，不會跳。`to` 多遠、`most` 最多幾棵，`height`、`trees`、`ready` 可以另外給遠處用的。
  - 起伏山地（整片都是樹）電腦上：四周約 5.5 萬棵、畫面內約 8,700 棵＝3.5 萬個三角形；整圈種完約 0.6 秒，分散在每格 1.5 毫秒；轉頭超過約 11 度或走 8 公尺才重挑，一次約 4 毫秒。**真手機未測**，手機請把 `to`、`most` 調小。
- 畫出來的樹冠（`forestCanopy`）太像地毯時，三個可選參數：`hold: 1` 背光的山坡整片暗下來（不給的話，影子圖畫不到的遠處每顆樹冠各自發亮）；`soft: [.06, .55]` 遠處早一點淡成平均色；`patchy: .7` 保留二十到六十公尺的樹群明暗。都不給就和以前一樣。
- 鏡頭跟在人後面：`uniforms.clear.value` 設成比人近一點的距離，擋在中間的枝葉就不畫（`createForestAround`）。
- 地面材質是自己的，遠山樹冠用 `forestCanopy(THREE, TSL, { sun }).crowns(xz, normal, pixel)` 混進去；`createForestGround` 也是用它做的。
- 路邊的坡（長草壓過路緣、灌木、半埋的石頭）：擺放用 `bankRules`，畫用兩個 `createForestAround`（草、石頭各一），一共 3 次繪製。看 `demo/bank.html`；模型在 meshmoor `nature/bank/`。

```js
const rules = Partmoor.bankRules({ height, cover: (x, z) => 0..1, edge: (x, z) => 離路緣幾公尺, dry: (x, z, h) => 0..1 });
const plants = Partmoor.createForestAround(THREE, TSL, { assets: 草和灌木, rules: rules.plants, height, sun, lean: true, sink: 0, farShadow: false, levels: [18, 48, 130], underLevels: [9, 19, 36] });
const stones = Partmoor.createForestAround(THREE, TSL, { assets: 石頭, rules: rules.stones, height, sun, lean: true, solid: true, sink: 0, sway: 0, levels: [14, 40, 120], underLevels: [6, 14, 34], most: [9000] });
```

- `createForestAround` 可以換成自己的擺放規則（`rules`）；`lean` 讓底部貼著斜坡；`solid` 給遠近同一張貼圖的東西（石頭），只畫一次。
- 看實際的樣子：`demo/forest.html`（站在路上、林子裡、空中俯看；500 × 500 公尺，約 1.6 萬棵）。
- 同一個座標永遠長同一棵，隔壁那塊用同一個種子就接得起來。只要規則不要畫面：`forestRules`，不用 three.js。
- 柳杉從海拔 500 公尺開始混進來，竹子在 1,100 公尺以下；`cedar`、`bamboo` 可以自己給。
- **知道哪裡是什麼林就給 `mix(x, z, h)`**（0.69.0，可選）：回傳 `{ kinds: { bamboo_clump: 1 }, scale: 1 }`，那裡的大樹就照這個比例種（沒載入的樹種會跳過）；回傳 `null` 的地方照原本的海拔規則。兩種林的界線會彎來彎去、互相混幾棵，晃動幅度是 `mixEdge`（公尺，不給是 12）。`scale` 給矮林用，例如紅樹林。不給 `mix` 就跟以前種得一模一樣。小樹和林下不受影響。
- **每種樹可以有自己的樹距**（0.87.0，可選）：`spacings: { taiwan_cypress_a: 6.5, mangrove_a: 3 }`，公尺；沒寫到的照 `spacing`。比它大的會把旁邊的樹擠開，比它小的一格多種幾棵，棵數跟整片用那個樹距差不多（測試抓 15% 以內）。沒有這些樹的地方一棵都不變。
- **兩套貼圖的樹可以種在同一片**（0.87.0）：`FOREST_SETS` 列出哪些樹共用一套圖，`forest`（舊的樹和林下）和 `forest_trees`（松、檜木、鐵杉、冷杉、木麻黃、水筆仔，meshmoor `nature/forest_trees/`）。`loadForestPlants` 不給名單只載第一套，跟以前一樣；`assets` 給陣列就混種。種樹只算一次，每多一套圖、而且那套樹在畫面裡，才多 2 次繪製（開 `distant` 是 3 次）。

```js
const forest = Partmoor.createForestAround(THREE, TSL, { assets, height, sun, mix, spacings });          // 一開始只有舊的樹
const more = await Partmoor.loadForestPlants(THREE, load, Partmoor.FOREST_SETS.forest_trees);           // 走到附近才下載
const groups = await forest.add(more, object => warmup.prepare(object));                                 // 著色器好了才換上，一格一格重種，中間不會空掉
```

  - `mix` 說了還沒載到的樹會跳過：載到以前回傳別的樹暫代。每套圖的 `near`、`far`、`distant`、`within` 在 `forest.groups`；`forest.near` 那幾個是第一套的。`most` 是全部加起來的上限。
- 樹高照模型算（0.87.0，以前寫死 27 公尺）：高的樹只剩樹頂在畫面裡也不會消失，矮的樹看不到就不畫。
- 地面網格 `position` 要是世界座標。遠處的地面會抬高到樹冠的高度，`levels` 最後一個數字和 `from` 要對得上。畫出來的樹冠是給 250 公尺以外看的，走到種樹範圍的邊緣會看出是一球一球：範圍要跟著玩家走，或種到走不到的地方。
- 自己改葉子材質的話，不要讓 three.js 翻背面的法線：樹是整棵當一顆球打光，翻了會半棵發黑。

## 用現成還是自己寫（2026-12）

- **水：自己寫。** three.js 的 Water 要把整個場景多畫一次，手機吃不消，也不知道哪裡深哪裡淺。
- **山林：自己寫。** 現成的（ez-tree、three.js 的 BatchedMesh 範例）只管「一棵樹」或「很多個一樣的」，沒有種樹規則、三級換法和遠山。樹的模型在 meshmoor，也是自己做的。
- 接觸泡沫和倒影（2026-12）：泡沫移植 Cozywater（MIT）看深度差的做法；倒影照 three.js `SSRNode`、`traceLinear`（MIT）走光線的方法改寫進水面自己的著色器。不整個用 `SSRNode`：它要另外輸出法線、金屬度，多幾道後製，手機太貴。不用 `norio/three-stylized-water`：原作授權不清楚。
- 水下畫面（2026-12）：three.js 本身沒有現成的水下零件；Abyssal Garden（MIT）是手寫 WGSL、綁自己的引擎，只能改寫，收水色、霧、水面圓窗。它的光紋函式長得像常見的 Shadertoy 範例、原始授權不明，沒有照抄，光紋自己寫。
- 踩痕（2026-12）：現成的只有綁 Babylon 的 snowflow_demo（MIT），收它的做法（繞回來的一張圖、一次畫完恢復和蓋印、旁邊隆起的一圈、粗地面的平滑），用 TSL 改寫；它的圖 67 MB，這裡縮到 17 MB 和 4 MB，蓋印從每次累加改成取最深。
- 雪的表面（2026-12）：three.js 沒有現成的；snowflow_demo（MIT）綁 Babylon 和 WGSL，收它的風吹紋路和受光，用 TSL 改寫。它靠 TAA 壓閃爍，這裡沒有 TAA，改成每一層紋路、每顆閃光小於像素就淡掉。它的雜訊沙丘地形沒搬。
- 舊水泥（2027-01）：找到的 [tsl-textures](https://github.com/boytchev/tsl-textures)（MIT）的 Concrete 只有表面小坑的法線，沒有水漬、積水、遠處淡出，也不吃濕度；所以自己寫，雜訊用 `ground` 的。不併進 `grime`：那邊座標以窗寬和樓層計、只回傳顏色，併進去用 `grime` 的遊戲都要多下載。
- 水泥近景（2027-01）：改寫 [GroundsJS](https://github.com/maxliebscher/GroundsJS)（Apache-2.0，commit `8313d356`）的板縫、崩邊、缺角、石子和視差搜尋。不整包引入：它先把一塊約 40 公尺的地烘成圖、把網格壓低，不能無限延伸；node 版還是實驗，沒有手機數據。這裡每個像素照公尺現算，縫用 `concrete` 原本的縫。
- 土近景（2027-01）：同一個來源的 `tilth`、`rammedEarth`、`crackedClay`。它的乾裂泥片是烘出來的圖加上翹起的網格，散落的石子是模型；這裡泥片每個像素現算，只收得到畫面裡的起伏，整塊掀起來的泥片和石子模型沒有搬。
- 沙、樹林近景（2027-01）：同一個來源的 `sand`、`forestFloor`、`forestRoots`。它的樹根是一條一條先排好、烘成圖加上隆起的網格，只能做 64 公尺；這裡順著柔和雜訊的等值線走，沒有邊界、每個像素現算，但不會從樹幹往外長。它的青苔、松針、枯枝、毬果是模型，沒有搬。
- 碎石、道碴近景（2027-01）：同一個來源的 `ballast`、`pebbles`、`gravel`。`gravel` 靠它的貼圖，不收；另外兩個是烘出來的圖加石頭模型，這裡每顆石頭每個像素現算，沒有圖也沒有模型，所以堆得比較滿，但沒有整顆高出地面的石頭。
- 農田和車痕近景（2027-01）：同一個來源 `country.js` 的 `field`、兩條輪溝和 `cart-track.js`。它的犁溝是真的把網格壓低、土塊是一顆顆模型；這裡只在像素上算，沒有模型。遠處不用它的 `furrows.js`：遊戲的貼圖已經有條紋。
- 路磚近景（2027-01）：同一個來源的 `pavers`、`clinker`、`cobbles`。它的磚縫自己排，跟遊戲的貼圖對不上，所以排列改成跟著貼圖，只收縫的深度、崩邊、磚肩、圓頂和縫裡的沙；青苔和不規則石板沒有搬。
- 柏油近景（2027-01）：同一個來源的 `brokenAsphalt`、`roadAsphalt`、`asphalt`。它是一塊固定的地，坑、補丁、人孔各一個，網格真的壓低；這裡照比例撒在任意長的路上，每個像素現算。人孔蓋、水溝蓋、路緣和散落的碎石模型沒有搬。

## 已經踩過的坑

- 沿流向讀幾次雜訊再平均，想拉出順流的白線：取樣點隔太遠變一排複製的斑點，隔太近拉不長，讀八次都不像。改成拿離岸距離當橫向座標查雜訊，線自己會沿著河彎走，三次就夠（`clearWaterNodes` 的 `rapids`）。
- 遠山在影子圖以外：只用樹冠自己的朝向打光，背光坡也會整片閃亮，半山腰還有一條橫的明暗線（就是影子圖的盡頭）。樹冠受的光不能比山坡多：`forestCanopy` 的 `hold`（`forest`）。
- TSL 裡有名字的函式（`setLayout`），同一個著色器出現兩份就編不過：`groundNodes` 同一份 three.js 只做一套，叫幾次都拿到同一套。
- 牆的舊色拿大塊雜訊去推邊緣，推太多（超過一塊的高度）深色就變成一座座平頂的塔；每塊之間留下全乾的洞，背光面會有一塊塊發藍的亮斑。推三成就好，潮的牆留一層底色（`concrete` 的 `patina.js`）。
- 水泥地像鋪磁磚：格線等距、筆直、一樣深，板的明暗又在板中間換一次，等於多一組格線。`groundYard` 第四個參數讓遊戲調淡、斷開、加裂縫，明暗改沿著縫換（`ground`）。
- 批次畫的東西轉個頭整批消失：three.js 只拿第一個的位置判斷在不在鏡頭裡，要關掉這個判斷。
- 水面只倒映天空顏色，晴天缺少沿波峰移動的日光亮帶：可選 `water.sunGlint`（建立時的參數），不另畫一次場景。
- 水面讀畫面深度，反向深度或有模板時整片沒效果，主控台說格式不合：three.js 預設只做一般深度的複本，格式要一樣才准複製。用 `drawnBefore`（`water`）。
- 只看深度差畫泡沫，緩坡沙灘和淺河床整片變白：再看後面那個面陡不陡，兩側的取樣點抬高一點，沙灘就碰不到（`water`）。
- 天邊的水映出水底的顏色：很遠時一個像素蓋住幾十公尺，光線第一步還在自己那格。每步至少走一個像素（`water`）。
- 地面用一種貼圖平鋪，從空中看是一格一格：`layerGround` 同一張用兩種大小疊，第二張轉向，用雜訊換。
- 山體光照太平：`groundRelief` 使用既有 DEM 坡度和光向塑形；設定海拔、距離及日光淡入，頂點算完只需一個插值和線性乘法，避免平地、近景和夜間變色。
- 高山遠處全是同色植被：`groundAlpine` 接收遊戲的海拔、坡度、距離、土地使用、色盤；與 `groundAlpineShare` 共用過渡公式。可用 `bounds: [minX, minZ, maxX, maxZ]` 與 `enabled` 限制區域；不讀新貼圖。若已有 TSL 同名雜訊函式，傳入第四參數（CPU 第三參數為相應數值噪音），避免重複定義。僅 WebGPURenderer（含 WebGL2 fallback）。
- 海拔積雪切出一道白線，遠看細斑閃爍：`groundSnow` 讓雪線隨世界位置和坡度變化，細斑小於像素時漸淡，過渡區外不算雜訊；海拔與位置必須使用同一套公尺尺度，雪區範圍由遊戲決定。
- 用 `outdoor` 的空氣（`airNode`）時，不透明的東西透明度那一格放的是別的數字；材質又開 `alphaToCoverage` 的話，草和樹會變半透明，看得到後面的地：`createForestAround` 給 `coverage: false`（`forest`）。
- 剔除用的樹高寫死 27 公尺：32 公尺的檜木只有樹頂在畫面裡時整格不見。照模型的高度算（`forest`）。
- 兩套貼圖的樹給同一個 `loadForestPlants`，整片只認第一張圖，樹葉變成別的樹的樹皮：照 `FOREST_SETS` 分開，各畫各的（`forest`）。不上下併成一張：樹皮往上重複貼（UV 到 4.9），併了會貼到別張。
- 一幀很慢就在下一幀多種一點：畫面卡一次，後面跟著再卡一次，手機開場多停約 0.3 秒。要連續四幀都慢才多種（`forest`）。
- 樹種在格子中間再亂數一點，斜看還是一排一排：亂數要鋪滿整格（`forest`）。
- 相鄰兩棵同種、同方向，一眼看出是複製的：每 3 × 3 格的方向錯開，測試會抓。
- 遠的樹換成照片以後變禿、變黑：縮小的貼圖把透明門檻放寬，法線朝鏡頭鼓起來。
- `positionNode` 裡對 `toVar()` 出來的法線再 `.assign()`，那行沒進著色器，翅膀彎了光卻不變：直接換成新的節點值，不要回頭寫同一個變數；用打光的亮度檢查法線（`shoal`）。
- 半精度的圖每格恢復一點點，會被捨入吃掉或放大，幾分鐘的恢復變成幾秒或永遠不動：時間先攢著，攢到一步有 1.5% 才畫（`imprint`）。
- 一格一段的輪胎痕，每一段頭尾的隆起疊在溝裡，變成一顆一顆：接著上一段的那一頭不隆起，已經壓下去的地方也不隆起（`imprint`）。
- 水漬用一層柔邊雜訊，近看是一坨坨一樣大的圓斑，像迷彩：六種大小疊起來再切一刀，邊緣才會碎；每種大小各轉一個角度，不然看得出格子（`concrete`）。
- 水漬的座標扭太多、邊線畫太多圈，變成大理石紋：扭動不超過半個斑，邊線兩圈就好（`concrete`）。
- 水漬一塊一塊還是像迷彩：邊是一條線、每個方向一樣長。`stainEdge` 把邊往兩側散開（染到的面積不變），`stainStretch` 順著一個方向拉長（`concrete`，tin-apocalypse#1375）。
- 近景開著的縫，走遠了就不見：原本遠處只畫有填料的那幾段。`open` 在同一個地方畫深色的線（`concrete`，tin-apocalypse#1375）。
- 青苔照高度加大塊雜訊，長成一叢叢灌木：上緣跟著水線走，越靠近水雜訊越小，只留細碎的邊（`concrete`）。
- 黑水痕拿一層雜訊切門檻、越往下門檻越高：每道都收成尖的，一排像牙齒。改成一道一道的長條，往下只變淡、不變窄；長短和起點用每道自己的亂數（`concrete`）。
- 細節淡掉之後，遠處比近處亮一階：淡到的是那一層的平均占比，不是 0；測試比遠近的平均亮度（`concrete`）。
- 板和板的高低差在縫中間直接換，填過的縫上多一條黑線：在縫的寬度裡慢慢換過去（`concreteClose`）。
- 往視線方向找只內插一次，縫的壁上有一圈圈等高線：找到之後在那一小段裡再夾一次（`concreteClose`）。
- 低的板整塊積水，走遠又乾掉：板的高低只拿來畫，積水只看縫和崩掉的地方（`concreteClose`）。
- 乾裂的縫每往視線方向走一步就重找一次最近的泥片，太貴；只記最近兩片，三條縫交會的地方會斷一截。記最近三片，兩兩比距離，走幾公分都對（`soilClose`）。
- 比例直接拿去比雜訊，給 .25 實際只有 1% 的地：雜訊大多擠在中間，要照它的分布彎一下；測試量 0、.25、.5、.75、1 各佔多少（`soilClose`）。
- 磚的高低差算進「多低」，濕度高一點整片磚面都在水下：只有最低的幾塊才算（`pavingClose`；水泥板完全不算）。
- 缺角的地方用縫的顏色倍率，看起來像沒缺：那裡的貼圖是磚面，不是縫，要另一個倍率（`pavingClose` 的 `pitColor`）。
- 乾的時候土塊很好看，一濕就整片淹掉、走遠又乾：近景的高低換算成「多低」不能太大，3 公分的坑濕度 .4 以上才開始有水（`soilClose` 的 `drain`）。
- 樹根一條條孤立躺在地上，兩頭都斷在空地，像蛇：不是變細就結束，是整條往下沉，沉下去的地方落葉還鼓著，低的邊緣有葉子蓋上去（`woodlandClose`）。
- 順著雜訊的等值線畫樹根，雜訊幾乎是平的地方攤成一大塊樹皮：坡度小的地方讓它沉下去（`woodlandClose`）。
- 沒有樹根的地方當成「高度 0 的樹根」，落葉堆之間的低處全被填平，一積水就整片淹：沒有就要當成很深。測試看水是不是只在低處（`woodlandClose`）。
- 水邊的紋路跟著「這一刻濕不濕」收平，浪一退紋路又冒出來：照離水面多高收（`sandClose` 的 `washed`）。
- 現算的石頭疊在畫了石頭的貼圖上，兩種石頭混成一團：近處把貼圖讀成平均色（`gravelClose` 給的 `dx`、`dy` 是放大過的）。
- 小石頭小於像素就拿掉，縫底露出來，中距離暗一圈；拿平均的高度和深淺頂著（`gravelClose`，測試比遠近亮度）。
- 有土的地方只有近處換成土，走近時地面整塊換顏色：`bare` 遠處也要有，兩邊用同一份分布（`gravelClose`）。
- 每顆石頭旁的水邊又斜又亮，太陽一照滿地白點：水面夠平才給亮，`water` 取三次方（`gravelClose`）。
- 雪的風紋離原點幾公里就不見了，近看一片平：方向和寬窄是拿座標去轉、去拉長的，離原點越遠轉動越多，紋路擠到比一個像素還細（tin-apocalypse#1292）。改成把位置往旁邊推幾公尺，推多少跟離原點多遠無關。
- 雪的閃光照原作的做法，遠一點就一閃一閃：原作靠 TAA 壓。閃光點不可以畫得比一個像素小，變大就照面積變暗，再遠就沒有（`ground` 的 `snowNodes`）。
- 測試用幾公里的大平面只切兩個三角形，WebGPU 上連純白地面都會微微變動，像是閃爍：地面切細再比，並且拿純白的當對照。
- 田的貼圖已經有條紋，近景自己再畫一套條距，走近條會跳位、兩套疊在一起：近景吃遊戲給的 `run`，條距和最高處照貼圖量（`fieldClose`）。
- 溝深以後還用土的 `drain`，一點雨就把土壟頂一起淹掉：越深 `drain` 要越小（`fieldClose`）。
- 手機上幾個 `sin` 就佔掉畫格的半成，一次讀圖約 7%：大片的起伏改用折線做的波，土塊改讀現成的圖（`fieldClose` 的 `low`）。
- 沒有裂的地方整片變暗：沒叫裂片去找，距離是 0 除以 0，有的顯示卡當成「就在縫上」。用 `plates` 的地方，開口一定要乘上「這裡有沒有要」（`asphaltClose`）。
- 一個算式在兩個 `If()` 裡都用到，只在第一個裡面算了，另一個拿到沒算過的值：兩邊要用的先在外面 `toVar()`（`asphaltClose`）。
- 坑洞走到跟前才冒出來：大的形狀不能跟裂縫一起淡掉，遠一點先畫成一塊深色；漆也要照同一個比例淡，不然淡出那一段坑裡浮著漆（`asphaltClose` 的 `far`）。
